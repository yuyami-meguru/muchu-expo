"use client";

/*
 * しろの でんしゃ うんてん（ひみつのホーム）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * しろが うんてんする 紙の でんしゃ「しろてつ」で、4 つの えきに とまる（1 回 やく 90 秒。朝 → 夕方 → 星の夜 → 日の出）。
 * うごき・線路・音は secret-unten-engine.ts、絵は secret-unten-data.ts（どれも この サイトだけの もの。本物の 会社・線路・えき・メロディーは 出てこない）
 * - うごかすのは たての レバー 1 本：つよい ブレーキ／ブレーキ／なし／ゆっくり／はやい（ドラッグ・おす・↑↓。スペースで ひじょう ブレーキ）。
 *   本物と おなじく、上が ブレーキ・下が すすむ。［くわしい］は 9 だん（おたすけ なし）
 * - ドアの 赤い しるしを「ここ」の 線に 合わせる：±50 cm ぴったり・±2 m じょうず・それ より ずれたら しろが なおす（いきすぎは「バックします」）。しっぱいは ない
 * - はじめての うんてん（と、さいこうが 4 m より 大きい あいだ・じょうずが 3 つ より 少なかった あと）は「ここから ブレーキ」の 点線と、とまる みこみの しるしが 出る
 * - はっしゃ メロディー：8 色の ベルで 4〜8 この 音を ならべると、えきを 出る ときに なる（なければ おまかせ）
 * - はちまきの 8 つの 四角と モーターの 音は、はやさで ド（赤）→ 高い ド（ピンク）。計器の おちゃは ゆれで かたむいて、らんぼうだと こぼれる
 * - ひみつの たのしみ：絵を おすと 汽笛（ともだちが とぶ・ねこが おきる・もぐらが 手を ふる・くじらが 出る）・すれちがう でんしゃ・ふみきり・4 つ ぴったりで にじ
 * - ごほうび（ぴったりが 画面に 出て 0.8 秒あと。それより 早く ページを はなれた・タブを かえたら その とき）：
 *   1 回の うんてんで はじめての ぴったり → きょうの おねがい track("unten")／えきごとに はじめての ぴったり → 夢中コイン 1 まい（4 えきぶん。1 回だけ）／
 *   1 回で 4 つとも ぴったり → ひみつ「ていしゃ名人」unlock("unten")
 * - 記録は その端末だけ（localStorage の muchu-unten。{ v: 1, runs, best, perfect, melody, paid }＝うんてんの 回数・4 えきの ずれの 合計の いちばん 小さい cm（-1 は なし）・
 *   ぴったりの 数・メロディー（0〜7 の 音）・コインを わたした えき（0〜3））。残せない ブラウザでも 遊べる
 * - ページが うごかないのは、走っている あいだの レバーの 上（まっている ときは レバーの 赤い にぎり）だけ。絵・ボタン・地図の 上では ページを うごかせる
 * - コマを 回すのは 走っている あいだだけ。ほかの タブ・白紙の 演出・絵が かくれたら 止める。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuUnten（state・auto(入り切り)・start・lever(だん)・warp(秒)・at(m, はやさ)・whistle・bench(回)・freeze）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import { CARD, colorsOf, createPaint, DOOR_X, DYES, lengthOf, METER, paintCard, paintGauge, RANKS, SHASHO, STATIONS, type Bit, type Card, type Scene, type Walker, type Who } from "./secret-unten-data";
import { BOGIES, BRIDGE, brakeFrom, createVoice, CROSS, DT, gradeOf, JOINT, KMH, LEGS, LIMITS, LINES, MEET, newTrain, NOSE, pilot, PPM, RANK_CM, rankOf, setNotch, softOf, SPEC, step, tooFast, TUNNEL, willStop, type Grade, type Mode, type Voice } from "./secret-unten-engine";
import "../secret-unten.css";

const DEV = process.env.NODE_ENV !== "production";
const FILE = "shiro-unten-menkyo.png";
/** 横向きの スマホ（上の 帯は はりつかない。箱は 左に 絵・右に 計器と レバー） */
const SIDEWAYS = "(orientation: landscape) and (max-height: 500px)";
const clock = () => performance.now();
const rand = () => Math.random();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

/* ───── レバーの だん（上から） ───── */

type Row = { n: number; a: string; b?: string; c: string };
const [RED, ORG, GRY, GRN, SKY] = ["#f08a82", "#fbc37c", "#e3e9f3", "#9fdcb5", "#a9def8"];
const ROWS: Record<Mode, readonly Row[]> = {
  easy: [
    { n: -2, a: "つよい", b: "ブレーキ", c: RED },
    { n: -1, a: "ブレーキ", c: ORG },
    { n: 0, a: "なし", c: GRY },
    { n: 1, a: "ゆっくり", c: GRN },
    { n: 2, a: "はやい", c: SKY },
  ],
  fine: [
    ...[-5, -4, -3, -2, -1].map((n) => ({ n, a: `ブレーキ\u00a0${-n}`, c: n < -3 ? RED : ORG })),
    { n: 0, a: "なし", c: GRY },
    ...[1, 2, 3].map((n) => ({ n, a: `すすむ\u00a0${n}`, c: n < 3 ? GRN : SKY })),
  ],
};
const nameOf = (m: Mode, n: number) => {
  const r = ROWS[m].find((x) => x.n === n);
  return r ? `${r.a}${r.b ? ` ${r.b}` : ""}` : "";
};
/** ふつうの ブレーキ（えきに ついたら この だん） */
const USUAL: Record<Mode, number> = { easy: -1, fine: -3 };

/* ───── はっしゃ メロディー（この サイトで 作った 音の ならび） ───── */

const ONPU = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "高い ド"] as const;
const OMAKASE = [0, 2, 4, 5, 7, 5, 4, 7] as const;
/** いちばん 少ない・多い 数と、1 つの 長さ（秒） */
const [MIN_N, MAX_N, BEAT] = [4, 8, 0.17];
const SHORT = STATIONS.map((s) => s.slice(0, 2));

/* ───── その端末だけの記録（localStorage の muchu-unten） ───── */

const KEY = "muchu-unten";
type Rec = { v: 1; runs: number; best: number; perfect: number; melody: readonly number[]; paid: readonly number[] };
const NO_REC: Rec = { v: 1, runs: 0, best: -1, perfect: 0, melody: [], paid: [] };
/** おたすけの 線（ここから ブレーキ）を、えらんで いなくても 出す：はじめて・合計が 4 m より 大きい あいだ */
const novice = (r: Rec) => r.runs === 0 || r.best > 400;
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const int = (v: unknown, none: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, 99999) : none);
    const list = (v: unknown, max: number) => (Array.isArray(v) ? (v as unknown[]).filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < max) : []);
    const melody = list(o.melody, 8).slice(0, MAX_N);
    return { v: 1, runs: int(o.runs, 0), best: int(o.best, -1), perfect: int(o.perfect, 0), melody: melody.length >= MIN_N ? melody : [], paid: [...new Set(list(o.paid, LEGS))] };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(p: Partial<Rec>) {
  recNow = { ...getRec(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(recNow));
  } catch {
    /* 残せないブラウザでも、開いているあいだは使える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    recNow = readRec();
    f();
  };
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 遊び ───── */

/** idle しろの えきで まっている・depart はじめの しゅっぱつ・run 走る（とまって いる 間も）・stop えきに ついた・end けっか */
type Phase = "idle" | "depart" | "run" | "stop" | "end";
type Stop = { cm: number; g: Grade };
type Judge = Stop & { soft: Grade; coin: boolean; k: number };
type Ui = { phase: Phase; held: boolean; mode: Mode; n: number; stops: readonly Stop[]; tip: string; glow: number | null; judge: Judge | null; kanko: boolean; help: boolean | null; card: Card | null; best: boolean; hit: number };
const UI0: Ui = { phase: "idle", held: false, mode: "easy", n: -1, stops: [], tip: "", glow: null, judge: null, kanko: false, help: null, card: null, best: false, hit: -1 };
/** began：はじまった（スマホなら 箱が ぜんぶ 見える ように） */
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; began(): void };
/** x0 → x1 へ t0 から d 秒で あるく（ドアの しるしからの ドット）。seat：のる・おりる 席 */
type Man = { who: Who; kind: "wait" | "in" | "out"; x0: number; x1: number; t0: number; d: number; seat: number };
type Game = ReturnType<typeof createGame>;
const man = (k: Who["k"], c: number): Who => ({ k, c });
/** はじめから のっている 人（席 7 つ）と、えきで まっている ともだち（0 は しろの えき。4 は おむかえ） */
const ABOARD: readonly (Who | null)[] = [man("hito", 0), man("usagi", 3), man("kuma", 5), null, null, null, null];
const CAST: readonly (readonly Who[])[] = [
  [man("hito", 2), man("kuma", 6)],
  [man("yuki", 4), man("penguin", 1), man("hito", 7)],
  [man("neko", 4), man("hito", 1), man("usagi", 5)],
  [man("hito", 3), man("usagi", 7), man("kuma", 2)],
  [man("hito", 0), man("usagi", 4), man("neko", 6)],
];
const SPOT = [-13, -40, 18] as const;
const JUDGE = ["すこし ずれた", "じょうず！", "ぴったり！"] as const;
const MARU = ["△", "○", "◎"] as const;
/** けっかの うしろの 絵：いちばん ひくい 高さと、その ときの ホームの 下の はし（ドット） */
const [LOW, LOW_PLATFORM] = [108, 92];
const GLYPHS = "しろのゆきうみほしはなえここからブレーキおちゃとじたあといすぎkm/hpゆのうんてんめんきょつちばめずれこりごたんぜでせつの名人めいじんベテラにまえみならぴったり0123456789.cz";

function createGame(cv: HTMLCanvasElement, mv: HTMLCanvasElement, map: HTMLElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: { c: CanvasRenderingContext2D; m: CanvasRenderingContext2D; paint: ReturnType<typeof createPaint>; font: string } | null = null;
  /** S：1 ドット（画面の 点）・W H：絵の ドットでの 大きさ・MS：計器の 1 ドット・seenH：けっかの 紙の 上に 見えている 高さ（CSS の px。0 は ぜんぶ）・dpr：1px の 点の 数 */
  let [S, W, H, MS, seenH, dpr] = [2, 240, 150, 2, 0, 1];
  let [gone, held, seen, auto, frozen, tracked] = [false, false, true, false, false, false];
  let mode: Mode = "easy";
  let phase: Phase = "idle";
  let help: boolean | null = null;
  let tr = newTrain(0);
  /** leg：いまの 区間・lever：レバーの だん・here：人が いる えき */
  let [leg, lever, here] = [0, -1, 0];
  /** gt：遊びの 時計（秒）・still：さいごに うごいて いた 時・jolt：とまった ときの ゆれ */
  let [gt, raf, last, acc, still, jolt, payT, cost, idleTo, endAt] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let [door, doorTo, lean, leanTo, happy, bow, bowTo] = [1, 1, 0, 0, 0, 0, 0];
  /** ばね：車体の ゆれ・おちゃの かたむき。tea：おちゃの のこり・spill：こぼれている */
  let [sway, swayV, tilt, tiltV, tea, spill] = [0, 0, 0, 0, 1, 0];
  let [signal, safe, robot, warned] = [false, true, false, false];
  let [whaleAt, meetAt, meetX, dingAt, dingN, flashTo] = [-9, -9, 0, 0, 0, -9];
  let [flash, tipNow, judgeN] = ["", "", 0];
  let glowNow: number | null = null;
  let move: { a: number; b: number; t0: number; d: number; f: () => void } | null = null;
  let stops: Stop[] = [];
  let riders: (Who | null)[] = [...ABOARD];
  let crowd: Man[] = [];
  let bits: Bit[] = [];
  let notes: { c: number; at: number }[] = [];
  let due: { at: number; f: () => void }[] = [];
  let bus: Bus | null = null;
  let voice: Voice | null = null;
  const owe = { track: false, unlock: false, coins: 0 };

  const live = () => phase !== "idle" && phase !== "end";
  const helpOn = () => help ?? novice(getRec());
  const line = () => LINES[Math.min(leg + 1, LEGS)];
  const later = (sec: number, f: () => void) => {
    due.push({ at: gt + sec, f });
    due.sort((a, b) => a.at - b.at);
  };
  const shout = (text: string, sec = 1.5) => {
    flash = text;
    flashTo = gt + sec;
  };

  /* ── 音 ── */

  function quiet() {
    voice?.end();
    bus?.stop();
    voice = null;
    bus = null;
  }
  function tune() {
    if (!(live() && !held && getSaved().sound && audioReady())) return quiet();
    if (voice) return;
    bus = makeBus();
    voice = bus && createVoice(bus.node);
  }
  /** ひとつだけの 音（走って いない ときは、その ときだけの 通り道で） */
  function once(f: (v: Voice) => void) {
    if (voice) return f(voice);
    if (!getSaved().sound) return;
    const b = makeBus();
    if (!b) return;
    const v = createVoice(b.node);
    f(v);
    window.setTimeout(() => {
      v.end();
      b.stop();
    }, 1300);
  }
  /** はっしゃ メロディー（えきの スピーカーから 8 色の 音ぷ）。おわる 秒を 返す */
  function sing(at: number) {
    const m = getRec().melody.length >= MIN_N ? getRec().melody : OMAKASE;
    m.forEach((k, i) =>
      later(at + i * BEAT, () => {
        notes.push({ c: k, at: gt });
        hooks.ui({ hit: k });
        ring("box", 0.55, [SCALE[k]]);
        ring("bell", 0.12, [SCALE[k] - 12]);
      }),
    );
    later(at + m.length * BEAT + 0.15, () => hooks.ui({ hit: -1 }));
    return at + m.length * BEAT;
  }

  /* ── ともだち（のる・おりる） ── */

  const gather = (i: number): Man[] => CAST[i].map((who, k) => ({ who, kind: "wait", x0: SPOT[k], x1: SPOT[k], t0: 0, d: 1, seat: -1 }));
  function walkTo(m: Man, x1: number, t0: number) {
    m.x1 = x1;
    m.t0 = t0;
    m.d = 0.3 + Math.abs(x1 - m.x0) / 34;
  }
  /** ドアが 開いた：おりる 人 → のる 人。さいごの えきでは みんな おりる */
  function swap(i: number) {
    const off = (tr.x - LINES[i]) * PPM;
    const doorAt = (k: number) => DOOR_X[k % 3] + off;
    const wait = crowd.filter((m) => m.kind === "wait");
    const sat = riders.flatMap((w, k) => (w ? [k] : [])).sort(() => rand() - 0.5);
    const out = i === LEGS ? sat : sat.slice(0, clamp(sat.length + wait.length - 6, 1, 4));
    out.forEach((k, j) => {
      const x0 = doorAt(j);
      const m: Man = { who: riders[k] as Who, kind: "out", x0, x1: x0, t0: 0, d: 1, seat: k };
      walkTo(m, i === LEGS ? [-22, -72, -44, -92, 34, -8, -110][j % 7] : x0 - 20 - j * 13, gt + 0.4 + j * 0.2);
      crowd.push(m);
    });
    if (i === LEGS) return;
    const free = riders.flatMap((w, k) => (!w || out.includes(k) ? [k] : []));
    wait.forEach((m, j) => {
      if (free[j] === undefined) return;
      m.seat = free[j];
      m.kind = "in";
      const near = [0, 1, 2].map(doorAt).sort((a, b) => Math.abs(a - m.x0) - Math.abs(b - m.x0))[0];
      walkTo(m, near, gt + 0.95 + j * 0.18);
    });
  }
  function people() {
    for (const m of crowd) {
      if (m.kind === "out" && m.seat >= 0 && gt >= m.t0) {
        if (riders[m.seat] === m.who) riders[m.seat] = null;
        m.seat = -1;
      }
      if (m.kind === "in" && m.seat >= 0 && gt >= m.t0 + m.d) {
        riders[m.seat] = m.who;
        m.seat = -2;
      }
    }
    if (crowd.some((m) => m.seat === -2)) crowd = crowd.filter((m) => m.seat !== -2);
  }
  function walkers(): Walker[] {
    const beat = Math.floor(gt * 7) % 2;
    const goal = here === LEGS && (phase === "stop" || phase === "end");
    return crowd.map((m) => {
      const u = clamp((gt - m.t0) / m.d, 0, 1);
      const there = u >= 1 || m.kind === "wait";
      const going = !there && u > 0;
      const wave = happy > 0 || (m.kind === "out" && there) || (m.kind === "wait" && phase === "run" && here === leg + 1 && LINES[here] - tr.x < 26) || goal;
      const party = happy > 0 || (goal && there);
      return {
        who: m.who,
        x: m.kind === "wait" ? m.x0 : m.x0 + (m.x1 - m.x0) * u,
        y: party && !going && !calm() ? Math.abs(Math.sin(gt * 8 + m.x1)) * 4 : 0,
        pose: going ? 1 + beat : wave && (calm() || beat) ? 3 : 0,
        flip: going ? m.x1 < m.x0 : m.kind !== "in" && m.x1 > 0,
        hide: m.kind === "in" ? clamp((gt - m.t0 - m.d + 0.18) / 0.18, 0, 1) : m.kind === "out" ? 1 - clamp((gt - m.t0) / 0.18, 0, 1) : undefined,
      };
    });
  }
  function burst(n: number, x: number, y: number, up = 46) {
    if (calm()) return;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (rand() - 0.5) * 2.3;
      const v = up * (0.5 + rand() * 0.9);
      bits.push({ x: x + (rand() - 0.5) * 14, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: DYES[i % 8], t: 0, life: 1 + rand() * 0.9, s: 1.5 + rand() * 1.5, g: 74 });
    }
  }

  /* ── えき（とまる → ドア → メロディー → しゅっぱつ しんこう） ── */

  /** at 秒あとに ドアが しまって、しさ かんこ、そして 走れる */
  function go(at: number) {
    later(at, () => {
      doorTo = 0;
      ring("bell", 0.16, [7, 4, 7, 4], 0.16);
      voice?.door(0.1);
      voice?.air(0.8, true);
    });
    later(at + 0.7, () => {
      signal = true;
      leanTo = 1;
      hooks.ui({ kanko: true });
      hooks.say("しゅっぱつ しんこう！");
      ring("chip", 0.16, [12, 19], 0.09);
    });
    later(at + 1.5, () => {
      phase = "run";
      leg = here;
      tr = { ...newTrain(tr.x), want: lever, n: lever };
      [still, acc, robot, warned] = [gt, 0, false, false];
      hooks.ui({ phase, judge: null });
    });
    later(at + 1.9, () => {
      leanTo = 0;
      hooks.ui({ kanko: false });
    });
  }
  function start(n = lever) {
    if (live() || gone) return;
    near();
    phase = "depart";
    [leg, here, lever, stops, bits, notes, due, move] = [0, 0, n, [], [], [], [], null];
    [tea, spill, safe, signal, door, doorTo, bow, bowTo, held, flashTo, tracked] = [1, 0, true, false, 1, 1, 0, 0, false, -9, false];
    tr = newTrain(0);
    riders = [...ABOARD];
    crowd = gather(0);
    cv.style.translate = "";
    crowd.forEach((m, j) => {
      m.kind = "in";
      m.seat = 3 + j;
      walkTo(m, DOOR_X[j], gt + 0.1 + j * 0.2);
    });
    hooks.ui({ phase, stops: [], card: null, judge: null, held: false, n: lever, kanko: false, best: false });
    hooks.say(`${STATIONS[0]}を しゅっぱつします。つぎは ${STATIONS[1]}。`);
    hooks.began();
    go(Math.max(1.5, sing(0.3)));
    kick();
  }
  /** とまった：e は 線からの ずれ（m。マイナスは てまえ）。forced：しろが よせる */
  function arrive(e: number, forced = false) {
    const i = leg + 1;
    const cm = clamp(Math.round(e * 100), -999, 999);
    const g = forced ? 0 : gradeOf(cm);
    [phase, here, signal] = ["stop", i, false];
    stops = [...stops, { cm, g }];
    putLever(USUAL[mode], true);
    const rec = getRec();
    const coin = g === 2 && !rec.paid.includes(leg);
    if (g === 2) {
      saveRec({ perfect: rec.perfect + 1, paid: coin ? [...rec.paid, leg] : rec.paid });
      if (coin) owe.coins++;
      if (!tracked) owe.track = true;
      tracked = true;
      if (i === LEGS && stops.every((s) => s.g === 2)) owe.unlock = true;
      pay();
      ring("bell", 0.34, [12, 16, 19, 24], 0.075);
      burst(34, W * view(), H * 0.55);
    } else if (g === 1) {
      ring("bell", 0.26, [7, 12, 16], 0.085);
      burst(12, W * view(), H * 0.55, 34);
    } else ring("pluck", 0.3, [7, 4], 0.13);
    const k = ++judgeN;
    [tipNow, glowNow] = ["", null];
    hooks.ui({ phase, stops, judge: { cm, g, soft: forced ? 1 : softOf(jolt), coin, k }, tip: "", glow: null });
    hooks.say(`${STATIONS[i]}。${JUDGE[g]} ${cm ? (cm < 0 ? "てまえ " : "いきすぎ ") : ""}${lengthOf(cm)}。${coin ? "コイン 1\u00a0まい。" : ""}`);
    later(i < LEGS ? 2.6 : 1.9, () => hooks.ui({ judge: null }));
    if (Math.abs(e) <= 2) return later(0.75, open);
    // しろが なおす（いきすぎは バック・てまえは そろそろ まえへ）
    leanTo = 1;
    later(1.7, () => {
      leanTo = 0;
      hooks.ui({ judge: null });
      const d = clamp(Math.abs(e) / 2.1, 1.4, 9);
      shout(e > 0 ? "バックします" : "まえへ すすみます", d);
      move = { a: tr.x, b: LINES[i], t0: gt, d, f: open };
      for (let j = 0; j < 14 && j * 0.5 < d - 0.2; j++) later(j * 0.5, () => ring("chip", 0.1, [e > 0 ? 19 : 12]));
    });
  }
  function open() {
    const i = here;
    flashTo = -9;
    doorTo = 1;
    ring("bell", 0.2, [16, 12], 0.24);
    voice?.door();
    voice?.air(1, true);
    swap(i);
    if (i < LEGS) return go(Math.max(2.35, sing(0.95)));
    // さいごの えき：みんなで おいわい
    const all = stops.every((s) => s.g === 2);
    later(0.7, () => {
      ring("box", 0.5, all ? [0, 4, 7, 12, 7, 12, 16, 19] : [0, 4, 7, 12], 0.13);
      burst(60, W * 0.5, H * 0.5, 70);
      if (all) bowTo = 1;
    });
    if (all) later(1.5, () => burst(60, W * 0.5, H * 0.45, 80));
    later(1.2, () => shout(all ? "4つ ぴったり！" : "おつかれさま！", 9));
    later(all ? 4.2 : 3, finish);
  }
  function finish() {
    const total = stops.reduce((s, x) => s + Math.abs(x.cm), 0);
    const rec = getRec();
    const best = rec.best < 0 || total < rec.best;
    saveRec({ runs: rec.runs + 1, best: best ? total : rec.best });
    if (help === null && stops.filter((s) => s.g).length < 3) help = true;
    [phase, endAt] = ["end", gt];
    const card: Card = { stops, total, rank: rankOf(total), tea, safe, day: todayKey() };
    ring("bell", 0.3, [0, 7, 12], 0.1);
    [tipNow, flashTo] = ["", -9];
    hooks.ui({ phase, card, best, judge: null, kanko: false, tip: "", glow: null, help });
    hooks.say(`4\u00a0つの えきに つきました。ずれの 合計は ${lengthOf(total)}。${RANKS[card.rank].name}。${best ? "さいこう きろく！" : ""}`);
  }

  /* ── レバー ── */

  function putLever(n: number, silent = false) {
    if (n === lever) return;
    const strong = n === SPEC[mode].min;
    const air = n < 0 || (lever < 0 && n === 0);
    lever = n;
    hooks.ui({ n });
    if (silent) return;
    try {
      navigator.vibrate?.(8);
    } catch {
      /* ふるえない 端末でも 同じ */
    }
    const u = (n - SPEC[mode].min) / (SPEC[mode].max - SPEC[mode].min);
    ring("chip", 0.26, [[0, 4, 7, 12, 16][Math.round(u * 4)]]);
    once((v) => {
      v.notch(strong);
      if (air) v.air(strong ? 1 : 0.5);
    });
  }
  /** レバーを n だんへ（ゆび・キー）。まっている ときに「すすむ」へ 入れたら しゅっぱつ */
  function pull(n: number) {
    near();
    if (held) resume();
    if (gone || phase === "end" || (tr.eb && phase === "run")) return;
    putLever(n);
    if (phase === "run") setNotch(tr, n);
    if (phase === "idle" && n > 0) return start(n);
    idleTo = gt + 0.2;
    kick();
  }
  function panic() {
    if (phase !== "run" || held || tr.eb || tr.v < 0.3) return;
    tr.eb = true;
    putLever(SPEC[mode].min);
    ring("chip", 0.2, [24, 24], 0.1);
  }
  function whistle() {
    near();
    if (held || gone) return;
    happy = 1.7;
    const inside = tr.x > TUNNEL[0] - 1 && tr.x < TUNNEL[1] + 1;
    once((v) => v.horn(inside));
    if (tr.x > TUNNEL[1] && tr.x < 350 && gt - whaleAt > 2.6) whaleAt = gt;
    idleTo = gt + 1.8;
    kick();
  }

  /* ── すすめる ── */

  /** ドアの しるしを 画面の どこに 出すか（えきでは 右より・走ると 前が よく 見える ように 左へ） */
  function view() {
    const on = phase === "run" || phase === "stop";
    return 0.62 - 0.2 * (on ? Math.min(smooth((tr.x - LINES[leg] - 1) / 22), smooth((line() - tr.x) / 14)) : 0);
  }
  /** a → b へ すすんだ：つぎめ・まんなか・すれちがい・くじら・はやさの きまり */
  function along(a: number, b: number) {
    BOGIES.forEach((off, k) => {
      if (Math.floor((a + off) / JOINT) === Math.floor((b + off) / JOINT)) return;
      voice?.joint(tr.v, k);
      swayV += (k % 2 ? -1 : 1) * Math.min(9, 2 + tr.v * 0.5);
    });
    const pass = (p: number) => a < p && b >= p;
    if (pass(LINES[leg] + 15)) {
      // 車内の おしらせ
      shout(`つぎは ${STATIONS[leg + 1]}`, 2.6);
      ring("box", 0.2, [12, 7], 0.28);
    }
    if (pass(58) && getRec().runs === 1 && !helpOn()) shout("しるし なしで いけるかな？", 2.4);
    if (pass((LINES[leg] + line()) / 2)) {
      here = leg + 1;
      crowd = gather(here);
      signal = false;
      notes = [];
    }
    if (pass(MEET - 24)) {
      [meetAt, meetX] = [gt, tr.x + 38];
      later(0.35, () => voice?.whoosh());
    }
    if (pass(314) && gt - whaleAt > 2.6) whaleAt = gt;
    for (const l of LIMITS) {
      if (b > l.from && b < l.to && tr.v * KMH > l.kmh + 5 && !warned) {
        [warned, safe] = [true, false];
        shout("ちょっと はやいよ！");
        ring("chip", 0.14, [4, 4], 0.14);
      }
      if (pass(l.to) && !warned) {
        shout("あんぜん うんてん！");
        ring("bell", 0.2, [12, 19], 0.09);
      }
    }
  }
  function sim() {
    const sp = SPEC[mode];
    const to = line();
    if (auto && !tr.eb) {
      const n = pilot(tr, sp, to);
      putLever(n);
      setNotch(tr, n);
    }
    if (tooFast(tr, to)) {
      tr.eb = true;
      robot = true;
      putLever(sp.min, true);
      voice?.air(1, true);
      ring("chip", 0.16, [19, 16], 0.1);
    }
    const x0 = tr.x;
    const j = step(tr, sp, to);
    if (tr.x > x0) along(x0, tr.x);
    if (j !== null) {
      tr = { ...tr, eb: false, want: lever, n: lever };
      jolt = j;
      voice?.stop(j);
    }
    if (tr.v > 0) still = gt;
    else rest(to);
  }
  /** とまっている（えきに ついたか・てまえか） */
  function rest(to: number) {
    const [e, wait] = [tr.x - to, gt - still];
    if (tr.x < LINES[leg] + 2.1 || lever > 0) return;
    if (e > 2 ? wait > 0.4 : e >= -2 && wait > 0.45) arrive(e);
    else if (e < -2 && e > -30 && wait > 7) arrive(e, true);
  }
  /** 小さな 案内（吹き出しと、レバーの 光る だん）。かわった ときだけ 画面へ */
  function coach(hint: number | null, flag: number | null) {
    if (phase === "end") return;
    let tip = gt < flashTo ? flash : "";
    let glow: number | null = null;
    if (phase === "run") {
      const sp = SPEC[mode];
      const left = line() - tr.x;
      const lim = LIMITS.find((l) => tr.x > l.from - 38 && tr.x < l.to - 4);
      if (tr.eb) tip = robot ? "じどう ブレーキ！" : "ひじょう ブレーキ！";
      else if (tr.v === 0 && tr.x < LINES[leg] + 2.1) {
        if (lever <= 0) [tip, glow] = [leg || !helpOn() ? "しゅっぱつ！" : mode === "easy" ? "レバーを「はやい」へ！" : "レバーを 下へ！", sp.max];
      } else if (tr.v === 0 && left > 2) {
        if (lever <= 0) [tip, glow] = [left > 30 ? "もっと まえへ！" : "もう すこし まえへ", left > 12 ? sp.max : 1];
      } else if (lim && tr.v * KMH > lim.kmh + 1 && gt > flashTo) [tip, glow] = [`${lim.kmh} まで ゆっくりね`, lever > 0 ? 0 : lever === 0 ? -1 : null];
      else if (hint !== null && lever >= 0) {
        const sec = (hint - tr.x) / Math.max(1, tr.v);
        if (sec < 0.05) [tip, glow] = ["いま！ ブレーキ！", USUAL[mode]];
        else if (sec < 1.5) [tip, glow] = ["もうすぐ ブレーキ…", null];
      } else if (flag !== null && tr.v > 1) {
        if (flag > line() + 2 && lever > sp.min) [tip, glow] = ["もっと つよく！", mode === "easy" ? sp.min : lever - 1];
        else if (flag < line() - 2.2) [tip, glow] = ["「なし」に もどして", 0];
      }
    }
    if (tip === tipNow && glow === glowNow) return;
    [tipNow, glowNow] = [tip, glow];
    hooks.ui({ tip, glow });
  }
  function advance(dt: number) {
    gt += dt;
    while (due.length && due[0].at <= gt) due.shift()?.f();
    tune();
    const x0 = tr.x;
    if (phase === "run") {
      for (acc += dt; acc >= DT && phase === "run"; acc -= DT) sim();
    } else if (move) {
      const u = clamp((gt - move.t0) / move.d, 0, 1);
      tr.x = move.a + (move.b - move.a) * smooth(u);
      if (u >= 1) {
        const f = move.f;
        move = null;
        f();
      }
    }
    const speed = phase === "run" ? tr.v : Math.abs(tr.x - x0) / Math.max(dt, 1e-4);
    people();
    const a = phase === "run" ? tr.a : 0;
    for (let k = 0; k < 4; k++) {
      const h = dt / 4;
      swayV += ((-a * 0.5 - sway) * 150 - swayV * 8) * h;
      sway += swayV * h;
      tiltV += ((-a * 0.34 - tilt) * 64 - tiltV * 3.6) * h;
      tilt += tiltV * h;
    }
    sway = clamp(sway, -2.4, 2.4);
    if (Math.abs(tilt) > 1 && live()) {
      tea = Math.max(0, tea - dt * 0.4 * (Math.abs(tilt) - 0.85));
      spill = 1;
    } else spill = Math.max(0, spill - dt * 1.6);
    door += clamp(doorTo - door, -dt / 0.5, dt / 0.5);
    lean += clamp(leanTo - lean, -dt / 0.16, dt / 0.16);
    bow += clamp(bowTo - bow, -dt, dt / 1.8);
    happy = Math.max(0, happy - dt);
    for (const b of bits) {
      b.t += dt;
      b.vy += b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    if (bits.length) bits = bits.filter((b) => b.t < b.life);
    if (notes.length) notes = notes.filter((n) => gt - n.at < 1.4);
    if (!voice) return;
    const mid = tr.x - 5;
    voice.drive(speed, phase === "run" ? tr.f : 0, colorsOf(speed), mid > TUNNEL[0] && mid < TUNNEL[1] ? "tunnel" : mid > BRIDGE[0] && mid < BRIDGE[1] ? "bridge" : "");
    const far = Math.abs(tr.x - 4 - CROSS);
    if (phase === "run" && far < 34 && gt - dingAt > 0.4) {
      dingAt = gt;
      voice.ding(dingN++, clamp(1.15 - far / 34, 0.1, 1), tr.x - 4 < CROSS ? 1 + tr.v * 0.002 : 1 - tr.v * 0.0026);
    }
  }

  /* ── 絵 ── */

  function draw() {
    if (!art) return;
    const sp = SPEC[mode];
    const to = line();
    const left = to - tr.x;
    const run = phase === "run";
    const hint = run && helpOn() && lever >= 0 && tr.v > 3 && left < 110 && left > 0 && !tr.eb ? brakeFrom(tr, sp, to, USUAL[mode]) : null;
    const flag = run && helpOn() && tr.n < 0 && tr.n === tr.want && tr.v > 0.2 && left < 90 && !tr.eb ? willStop(tr, sp) : null;
    coach(hint, flag);
    const other = gt - meetAt < 6 ? meetX - 17 * (gt - meetAt) : null;
    const scene: Scene = {
      now: gt, x: tr.x, v: run ? tr.v : move ? 1 : 0, sway: calm() ? 0 : sway, at: view(), door, lean, happy, signal, riders, walkers: walkers(), bits, notes: notes.map((n) => ({ c: n.c, t: gt - n.at })),
      hint: hint === null ? null : hint + NOSE, tipY: (42 * dpr) / S, flag, rainbow: bow, calm: calm(), here, line: to, whale: gt - whaleAt < 2.5 ? gt - whaleAt : -1, passing: other !== null && other > tr.x - 60 ? other : null,
    };
    art.paint.draw(art.c, S, W, phase === "end" && seenH ? clamp(Math.floor((seenH * dpr) / S), LOW, H) : H, scene, art.font);
    const lim = LIMITS.find((l) => tr.x > l.from - 48 && tr.x < l.to);
    paintGauge(
      art.m, MS,
      {
        v: run ? tr.v : 0, limit: run && lim ? lim.kmh : 0, left: run ? left : null, name: run ? SHORT[leg + 1] : STATIONS[here], tea, tilt: calm() ? clamp(tilt, -0.4, 0.4) : tilt, spill, shut: door < 0.05, dark: mqDark.matches,
      },
      art.font,
    );
    const q = Math.min(leg, LEGS - 1);
    map.style.setProperty("--p", ((q + clamp((tr.x - LINES[q]) / (LINES[q + 1] - LINES[q]), 0, 1)) / LEGS).toFixed(4));
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    const q = mv.parentElement?.getBoundingClientRect();
    if (!art || !q || r.width < 40) return;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    S = Math.max(1, Math.round(dpr * Math.min(clamp(r.width / 230, 1.5, 2), r.height / 112)));
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    W = Math.ceil(cv.width / S);
    H = Math.ceil(cv.height / S);
    // 計器は わくに 入って、ドットが そろう 大きさに
    MS = Math.max(1, Math.floor(Math.min((q.width * dpr) / METER.w, (q.height * dpr) / METER.h)));
    mv.width = METER.w * MS;
    mv.height = METER.h * MS;
    mv.style.width = `${mv.width / dpr}px`;
    cv.style.translate = phase === "end" && seenH ? `0 ${-Math.max(0, (LOW_PLATFORM * S) / dpr - seenH)}px` : "";
    draw();
  }
  function near() {
    if (art || gone) return;
    const [c, m] = [cv.getContext("2d"), mv.getContext("2d")];
    if (!c || !m) return;
    art = { c, m, paint: createPaint(), font: getComputedStyle(cv).fontFamily || "sans-serif" };
    if (phase === "idle") crowd = gather(0);
    ro?.observe(cv);
    if (mv.parentElement) ro?.observe(mv.parentElement);
    layout();
    document.fonts?.load(`16px ${art.font}`, GLYPHS).then(() => draw(), () => {});
  }

  /* ── コマ ── */

  function busy() {
    if (phase === "idle") return gt < idleTo || happy > 0;
    if (phase === "end") return gt < endAt + 9 || happy > 0 || bits.length > 0;
    // 長い あいだ とまって いる：絵も 休む（レバーで また うごく）
    return !(phase === "run" && tr.v === 0 && lever <= 0 && !due.length && gt - still > 20);
  }
  function loop(ms: number) {
    raf = 0;
    if (gone || held || !seen || frozen) return;
    // 1 秒に 60 コマまで（はやい 画面でも）
    if (ms - last < 11) {
      raf = requestAnimationFrame(loop);
      return;
    }
    const dt = clamp((ms - last) / 1000, 0, 0.05);
    last = ms;
    const c0 = DEV ? clock() : 0;
    advance(dt);
    draw();
    if (DEV) cost = cost * 0.9 + (clock() - c0) * 0.1;
    if (busy()) raf = requestAnimationFrame(loop);
    else quiet();
  }
  function kick() {
    if (raf || gone || held || !seen || frozen || !art || document.hidden || !busy()) return;
    last = clock();
    raf = requestAnimationFrame(loop);
  }

  /* ── ごほうび ── */

  function pay() {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  }
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.track) track("unten");
    if (owe.unlock) unlock("unten");
    if (owe.coins) addCoins(owe.coins);
    owe.track = false;
    owe.unlock = false;
    owe.coins = 0;
  }

  /* ── 止める・つづける ── */

  function hold() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    quiet();
    if (!live() || held) return;
    held = true;
    hooks.ui({ held: true });
    draw();
  }
  function resume() {
    if (!held) return;
    held = false;
    hooks.ui({ held: false });
    kick();
  }
  const onTheme = () => draw();
  const onVis = () => {
    if (!document.hidden) return kick();
    hold();
    payOut();
  };
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", payOut);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  /** けっかの 紙が 出た：絵の 見えている 高さ（CSS の px）。小さい 画面では でんしゃが 見える ように 絵を 上げる */
  function peek(px: number) {
    seenH = px;
    layout();
    kick();
  }
  function license(to: HTMLCanvasElement, d: Card) {
    const c = to.getContext("2d");
    if (!c) return;
    to.width = CARD.w;
    to.height = CARD.h;
    paintCard(c, d, getComputedStyle(cv).fontFamily || "sans-serif");
  }

  return {
    near,
    hold,
    resume,
    start,
    pull,
    panic,
    whistle,
    license,
    peek,
    live: () => live() && !held,
    /** ↑↓：1 だん うごかす */
    nudge: (d: number) => pull(clamp(lever + d, SPEC[mode].min, SPEC[mode].max)),
    setMode(m: Mode) {
      if (m === mode || live()) return;
      [mode, lever] = [m, USUAL[m]];
      hooks.ui({ mode, n: lever });
      draw();
    },
    setHelp(v: boolean) {
      help = v;
      hooks.ui({ help });
      draw();
    },
    /** 画面に 入った・はなれた（かくれたら 止める） */
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else hold();
    },
    /** めんきょを 画像に（共有は おした その場で ないと ことわられるので、すぐに 作る） */
    photo(d: Card): Blob | null {
      try {
        const out = document.createElement("canvas");
        license(out, d);
        const url = out.toDataURL("image/png");
        const bin = atob(url.slice(url.indexOf(",") + 1));
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new Blob([u8], { type: "image/png" });
      } catch {
        return null;
      }
    },
    destroy() {
      gone = true;
      window.cancelAnimationFrame(raf);
      quiet();
      if (payT) payOut();
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", payOut);
    },
    dev: DEV
      ? {
          state: () => ({ phase, held, seen, mode, lever, leg, here, gt, x: tr.x, v: tr.v, a: tr.a, left: line() - tr.x, stops, tea, safe, door, tip: tipNow, glow: glowNow, riders: riders.filter(Boolean).length, crowd: crowd.length, due: due.length, raf: raf > 0, ready: !!art, voice: !!voice, S, W, H, MS, cost, owe: { ...owe }, rec: getRec(), help: helpOn(), bow }),
          auto: (v: boolean) => void (auto = v),
          start: (n?: number) => start(n),
          lever: (n: number) => pull(n),
          whistle,
          /** 絵を 出さずに すすめる（秒） */
          warp(sec: number) {
            near();
            for (let k = 0; k < sec * 60; k++) advance(1 / 60);
            draw();
          },
          /** その 場所へ（m・はやさ m/s） */
          at(x: number, v = 0) {
            near();
            if (!live()) start(lever);
            [due, notes, move, phase] = [[], [], null, "run"];
            leg = clamp(LINES.findIndex((l) => l > x + 2) - 1, 0, LEGS - 1);
            here = x > (LINES[leg] + LINES[leg + 1]) / 2 ? leg + 1 : leg;
            [door, doorTo, lean, leanTo, still] = [0, 0, 0, 0, gt];
            crowd = gather(here);
            tr = { ...newTrain(x), v, want: lever, n: lever };
            hooks.ui({ phase, kanko: false, judge: null });
            draw();
          },
          freeze(v = true) {
            frozen = v;
            window.cancelAnimationFrame(raf);
            raf = 0;
            kick();
          },
          bench(n = 100) {
            near();
            const c0 = clock();
            for (let k = 0; k < n; k++) draw();
            return (clock() - c0) / n;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

const KEYS = ["↑↓ レバー", "スペース ひじょう ブレーキ", "Enter 汽笛", "P とめる"] as const;
const HOW: readonly (readonly [string, string, string])[] = [
  [SKY, "「はやい」で しゅっぱつ", "「なし」なら すーっと ころがるよ"],
  [ORG, "はやめに ブレーキ", "きくのは 少し あと"],
  [RED, "赤い しるしを「ここ」へ", "50\u00a0cm までが ぴったり"],
];

export function SecretUnten() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  /** つくっている メロディー（null は 記録の まま） */
  const [draft, setDraft] = useState<readonly number[] | null>(null);
  const [hitBell, setHitBell] = useState(-1);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const mvRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const licRef = useRef<HTMLCanvasElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const leverRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** レバーを つかんでいる ゆびと だん・キーで あそんでいる・ためしに きく 時計 */
  const grab = useRef<{ id: number; i: number } | null>(null);
  const kb = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const [cv, mv, map, stage] = [cvRef.current, mvRef.current, mapRef.current, stageRef.current];
    if (!cv || !mv || !map || !stage) return;
    const g = createGame(cv, mv, map, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((x) => (x === t ? `${t} ` : t)),
      began: () => {
        // 箱の 上か 下が かくれていたら、ぜんぶ 見える ように（上の 帯・下の タブの ぶんも。入りきらなければ 上を そろえる）
        const r = boxRef.current?.getBoundingClientRect();
        if (!r) return;
        const tabs = document.querySelector(".shell-tabs")?.getBoundingClientRect();
        const [lo, hi] = [window.matchMedia(SIDEWAYS).matches ? 8 : 64, (tabs?.height ? tabs.top : window.innerHeight) - 8];
        const by = r.top < lo || r.height > hi - lo ? r.top - lo : r.bottom > hi ? r.bottom - hi : 0;
        if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 章が 近づいたら（手が あいた ときに）描く・絵が かくれたら 止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuUnten = g.dev;
    const bells = timers.current;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      for (const t of bells) window.clearTimeout(t);
      if (DEV) delete wnd.__muchuUnten;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // けっかが 出た：めんきょを かく。キーで あそんでいた 人は［もういちど］へ
  useEffect(() => {
    if (!ui.card) return;
    if (licRef.current) gameRef.current?.license(licRef.current, ui.card);
    const fit = () => {
      const [e, t] = [endRef.current, stageRef.current];
      if (e && t) gameRef.current?.peek(e.offsetLeft > t.offsetLeft + 40 ? t.offsetHeight : e.offsetTop - t.offsetTop);
    };
    fit();
    if (kb.current) boxRef.current?.querySelector<HTMLButtonElement>(".hs-un-again")?.focus({ preventScroll: true });
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [ui.card]);
  useEffect(() => {
    if (!shown) return;
    const b = saveRef.current;
    return () => {
      URL.revokeObjectURL(shown);
      b?.focus({ preventScroll: true });
    };
  }, [shown]);

  const rows = ROWS[ui.mode];
  const live = ui.phase !== "idle" && ui.phase !== "end";
  const help = ui.help ?? novice(rec);
  const card = ui.card;

  /* ── ボタン ── */

  /** ［しゅっぱつ！］［つづける］［プワン！］［もういちど］ */
  const go = () => {
    const g = gameRef.current;
    if (!g) return;
    primeAudio();
    if (!ui.held && live) return g.whistle();
    if (ui.held) g.resume();
    else g.start();
    // ↑↓ で すぐ うごかせる ように（けっかの 下から 出て きてから）
    requestAnimationFrame(() => leverRef.current?.focus({ preventScroll: true }));
  };
  const toot = () => {
    const g = gameRef.current;
    if (!g) return;
    primeAudio();
    if (ui.held) g.resume();
    else g.whistle();
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  /* ── レバー ── */

  /** 画面の 高さ → なん だん目（小数） */
  const rowAt = (e: { clientY: number; currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    return clamp(((e.clientY - r.top - 3) / Math.max(1, r.height - 6)) * rows.length, 0, rows.length - 0.01);
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    kb.current = false;
    // まっている ときは、にぎりを つかんで 下へ。ほかは おして はなしたら（ページを うごかす ゆびでは はじまらない）
    if (!live && !(e.target as HTMLElement).classList.contains("hs-un-knob")) return;
    primeAudio();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* とらえられなくても、レバーの 上なら うごく */
    }
    const i = Math.floor(rowAt(e));
    grab.current = { id: e.pointerId, i };
    if (live) g.pull(rows[i].n);
  };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const q = grab.current;
    if (!q || q.id !== e.pointerId) return;
    // さかい目で ふるえない ように、少し 行きすぎてから かわる
    const f = rowAt(e);
    const i = f < q.i ? Math.min(q.i, Math.floor(f + 0.14)) : f >= q.i + 1 ? Math.max(q.i, Math.floor(f - 0.14)) : q.i;
    if (i === q.i) return;
    grab.current = { id: q.id, i };
    gameRef.current?.pull(rows[i].n);
  };
  const drop = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grab.current?.id === e.pointerId) grab.current = null;
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
  };
  const tapLever = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (live || e.detail === 0) return;
    primeAudio();
    gameRef.current?.pull(rows[Math.floor(rowAt(e))].n);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (e.target === leverRef.current && /^(Arrow(Up|Down)|Home|End| |Enter)$/.test(k)) {
      e.preventDefault();
      if (e.repeat) return;
      primeAudio();
      kb.current = true;
      if (k === " ") return g.panic();
      if (k === "Enter") return go();
      if (k === "Home" || k === "End") return g.pull(SPEC[ui.mode][k === "Home" ? "min" : "max"]);
      return g.nudge(k === "ArrowUp" ? -1 : 1);
    }
    if ((k === "p" || k === "P" || k === "Escape") && g.live() && !e.repeat) {
      e.preventDefault();
      g.hold();
    }
  };

  /* ── メロディー ── */

  const song = draft ?? (rec.melody.length ? rec.melody : OMAKASE);
  const need = draft && draft.length < MIN_N ? MIN_N - draft.length : 0;
  const lit = ui.hit >= 0 ? ui.hit : hitBell;
  const stopBells = () => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current.length = 0;
    setHitBell(-1);
  };
  const bell = (k: number) => {
    primeAudio();
    stopBells();
    ring("box", 0.6, [SCALE[k]]);
    const next = draft && draft.length < MAX_N ? [...draft, k] : [k];
    setDraft(next);
    if (next.length >= MIN_N) saveRec({ melody: next });
    setSaid(`${ONPU[k]}。${nb(next.length, "こ")}`);
    setHitBell(k);
    timers.current.push(window.setTimeout(() => setHitBell(-1), 180));
  };
  const listen = () => {
    primeAudio();
    stopBells();
    song.forEach((k, i) => {
      ring("box", 0.6, [SCALE[k]], 0, i * BEAT);
      timers.current.push(window.setTimeout(() => setHitBell(k), i * BEAT * 1000));
    });
    timers.current.push(window.setTimeout(() => setHitBell(-1), song.length * BEAT * 1000 + 120));
  };
  const reset = () => {
    primeAudio();
    stopBells();
    setDraft(null);
    saveRec({ melody: [] });
    ring("chip", 0.14, [7, 12], 0.07);
    setSaid("メロディーを おまかせに もどしました。");
  };

  /** ［めんきょを 保存］：スマホは 共有の 画面 → だめなら 大きく 見せて 長押し、パソコンは ファイル */
  const save = async () => {
    const g = gameRef.current;
    if (!g || saving || !card) return;
    primeAudio();
    const b = g.photo(card);
    if (!b) return setSaid("画像に できませんでした。もう一度 おしてみてね。");
    setSaving(true);
    try {
      const file = typeof File === "function" ? new File([b], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "うんてん めんきょ" });
          setSaid("画像を、共有の 画面に 出しました。");
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(b));
        setSaid("画像を 出しました。長押しして 保存してね。");
        return;
      }
      const url = URL.createObjectURL(b);
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.3, [0, 7, 12], 0.08);
      setSaid(`画像を 保存しました（${FILE}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setSaving(false);
    }
  };
  const closeShown = () => setShown(null);

  return (
    <section className="hm-sec hs-un" aria-labelledby="hs-un-h">
      <div className="hm-wrap">
        <h2 id="hs-un-h" className="hm-h2 px-title">
          しろの<wbr />でんしゃ<wbr />うんてん
        </h2>
        <p className="hm-lead">
          <span className="keep">{"レバーを うごかして、"}</span>
          <span className="keep">{"えきに ぴったり とまろう。"}</span>
        </p>

        <div className="hs-un-game">
          <div ref={boxRef} className={`hs-un-box${live ? " is-live" : ""}`} onKeyDown={key}>
            <div ref={mapRef} className="hs-un-map" role="img" aria-label={`えきの 地図。${STATIONS.slice(1).map((s, i) => (ui.stops[i] ? `${s} ${JUDGE[ui.stops[i].g]}` : s)).join("、")}`}>
              {SHORT.map((s, i) => {
                const g = i ? ui.stops[i - 1]?.g : undefined;
                return (
                  <span key={s} className={g === undefined ? undefined : `is-g${g}`}>
                    <b>{g === undefined ? "" : MARU[g]}</b>
                    {s}
                  </span>
                );
              })}
              <Sprite name="densha" size={22} className="hs-un-me" />
            </div>

            <div ref={stageRef} className="hs-un-stage" onClick={toot}>
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`でんしゃの 絵。${live ? `つぎは ${STATIONS[Math.min(ui.stops.length + 1, LEGS)]}` : STATIONS[card ? LEGS : 0]}。おすと 汽笛が なる`} />
              {live && !ui.held && (
                <button
                  type="button"
                  className="hs-un-pause"
                  aria-label="とめる"
                  onClick={(e) => {
                    e.stopPropagation();
                    gameRef.current?.hold();
                  }}
                />
              )}
              {ui.held && (
                <button type="button" className="hs-un-btn hs-un-cont" onClick={go}>
                  {"つづける"}
                </button>
              )}
              {!ui.held && ui.tip && (
                <p key={ui.tip} className={`hs-un-tip${ui.glow !== null ? " is-do" : ""}${ui.stops.length === LEGS ? " is-low" : ""}`} aria-hidden="true">
                  {ui.tip}
                </p>
              )}
              {!ui.held && ui.judge && (
                <p key={ui.judge.k} className={`hs-un-judge is-g${ui.judge.g}`} aria-hidden="true">
                  <b>
                    {JUDGE[ui.judge.g]}
                    <small>{lengthOf(ui.judge.cm)}</small>
                  </b>
                  <span>
                    {ui.judge.cm !== 0 && <i>{ui.judge.cm < 0 ? "てまえ" : "いきすぎ"}</i>}
                    {ui.judge.soft === 2 && <i className="is-soft">{"ふんわり"}</i>}
                    {ui.judge.coin && <i className="is-coin">{"コイン +1"}</i>}
                  </span>
                </p>
              )}
              {!ui.held && ui.kanko && (
                <p className="hs-un-kanko" aria-hidden="true">
                  <Pixels rows={SHASHO} size={98} />
                  <b>
                    <span className="keep">{"しゅっぱつ"}</span> <span className="keep">{"しんこう！"}</span>
                  </b>
                </p>
              )}
            </div>

            <div className="hs-un-desk" inert={!!card}>
              <div className="hs-un-left">
                <div className="hs-un-meter">
                  <canvas ref={mvRef} width={METER.w} height={METER.h} role="img" aria-label="はやさと、えきまでの 長さの 計器。おちゃが こぼれない ように うんてんしよう" />
                </div>
                <button type="button" className={`hs-un-btn hs-un-main${live && !ui.held ? " is-horn" : ""}`} onClick={go} onContextMenu={noMenu}>
                  {ui.held ? "つづける" : live ? "プワン！" : "しゅっぱつ！"}
                </button>
              </div>
              <div
                ref={leverRef}
                className={`hs-un-lever is-${ui.mode}`}
                style={{ "--n": rows.length, "--i": rows.findIndex((r) => r.n === ui.n) } as CSSProperties}
                role="slider"
                tabIndex={0}
                aria-label="うんてんの レバー（上が ブレーキ、下が すすむ）"
                aria-orientation="vertical"
                aria-valuemin={SPEC[ui.mode].min}
                aria-valuemax={SPEC[ui.mode].max}
                aria-valuenow={ui.n}
                aria-valuetext={nameOf(ui.mode, ui.n)}
                aria-describedby="hs-un-keys"
                onPointerDown={down}
                onPointerMove={drag}
                onPointerUp={drop}
                onPointerCancel={drop}
                onLostPointerCapture={drop}
                onClick={tapLever}
                onContextMenu={noMenu}
              >
                {rows.map((r) => (
                  <span key={r.n} className={`${r.n === ui.n ? "is-on" : ""}${ui.glow === r.n && !ui.held ? " is-glow" : ""}`} style={{ "--c": r.c } as CSSProperties}>
                    {r.a}
                    {r.b && (
                      <>
                        {" "}
                        <br />
                        {r.b}
                      </>
                    )}
                  </span>
                ))}
                <i className="hs-un-knob" />
              </div>
            </div>

            {card && (
              <div ref={endRef} className="hs-un-end" role="group" aria-label="けっか">
                <em>{rec.runs === 1 ? "はじめての きろく！" : ui.best ? "さいこう きろく！" : card.stops.every((x) => x.g === 2) ? "4つ ぴったり！" : "おつかれさま！"}</em>
                <canvas ref={licRef} width={CARD.w} height={CARD.h} role="img" aria-label={`うんてん めんきょ。${RANKS[card.rank].name}。ずれの 合計 ${lengthOf(card.total)}。おちゃの のこり ${nb(Math.round(card.tea * 100), "パーセント")}`} />
                <div>
                  <p className="hs-un-next">
                    {card.rank ? (
                      <>
                        <span className="keep">{`あと ${lengthOf(card.total - RANK_CM[card.rank - 1])} へらすと`}</span> <span className="keep">{`「${RANKS[card.rank - 1].name}」`}</span>
                      </>
                    ) : (
                      "いちばん 上の めんきょだよ！"
                    )}
                  </p>
                  <div className="hs-un-end-b">
                    <button type="button" className="hs-un-btn hs-un-again" onClick={go}>
                      {"もういちど"}
                    </button>
                    <button ref={saveRef} type="button" className="hs-un-btn" disabled={saving} onClick={save}>
                      {"めんきょを 保存"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="hs-un-side">
            <div className="hs-un-mel" role="group" aria-label="はっしゃ メロディー">
              <p>{"はっしゃ メロディーを つくろう"}</p>
              <div className="hs-un-bells">
                {ONPU.map((s, k) => (
                  <button key={s} type="button" className={lit === k ? "is-hit" : undefined} style={{ "--c": DYES[k] } as CSSProperties} aria-label={s} onClick={() => bell(k)}>
                    {k === 7 ? "ド" : s}
                  </button>
                ))}
              </div>
              <div className="hs-un-song">
                <svg viewBox="0 0 96 12" role="img" aria-label={`いまの メロディー：${song.map((k) => ONPU[k]).join("、")}`}>
                  {song.map((k, i) => (
                    <path key={i} d={`M${i * 12 + 1} ${9 - k}h10v3h-10z`} fill={DYES[k]} />
                  ))}
                </svg>
                <button type="button" onClick={listen}>
                  {"きく"}
                </button>
                <button type="button" onClick={reset}>
                  {"おまかせ"}
                </button>
              </div>
              <small>{need ? `あと ${nb(need, "こ")}！` : "4つから 8つ。えきを 出る ときに なるよ"}</small>
            </div>
            <ol className="hs-un-how" aria-label="あそびかた">
              {HOW.map(([c, a, b]) => (
                <li key={a} style={{ "--c": c } as CSSProperties}>
                  <b>{a}</b>
                  {b}
                </li>
              ))}
            </ol>
            <div className="hs-un-seg" role="group" aria-label="うんてんの しかた">
              {([["easy", "かんたん", "5だん"], ["fine", "くわしい", "9だん"]] as const).map(([m, a, b]) => (
                <button key={m} type="button" aria-pressed={ui.mode === m} disabled={live} onClick={() => gameRef.current?.setMode(m)}>
                  {a}
                  <small>{b}</small>
                </button>
              ))}
              <button type="button" aria-pressed={help} onClick={() => gameRef.current?.setHelp(!help)}>
                {"おたすけ"}
                <small>{help ? "あり" : "なし"}</small>
              </button>
            </div>
            <p className="hs-un-rec">
              <span className="keep">{`さいこう ${rec.best < 0 ? "—" : lengthOf(rec.best)}`}</span>
              <span className="keep">{`うんてん ${nb(rec.runs, "かい")}`}</span>
              <span className="keep">{`ぴったり ${nb(rec.perfect, "かい")}`}</span>
            </p>
            <SoundSwitch />
            <p id="hs-un-keys" className="hs-un-keys">
              {KEYS.map((k) => (
                <span key={k} className="keep">{`${k} `}</span>
              ))}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>

        {shown && (
          <div className="hs-un-shown" role="dialog" aria-modal="true" aria-label="保存する 画像" onKeyDown={(e) => (e.key === "Escape" ? closeShown() : e.key === "Tab" && e.preventDefault())}>
            <div className="hs-un-shown-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt="うんてん めんきょの 画像" />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に 保存」などを えらんでね。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closeShown}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
