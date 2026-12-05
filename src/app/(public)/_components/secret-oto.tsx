"use client";

/*
 * ドレミ あてっこ（ひみつのホーム）。v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
 * 鳴った 音（ドレミ…）が、白い バンダナの 8 色の どれかを 耳で あてる。
 * - はじめは「れんしゅう」：8 色の けんばん（赤＝ド … ピンク＝たかい ド）を おすと、その 音が 鳴る
 * - あてっこは 1 回 10 もん。やさしい（ド・ミ・ソだけ。さいしょに きじゅんの ド）・ふつう（8 つ。きじゅんの ド）・
 *   むずかしい（8 つ。きじゅん なし。ときどき 2 つの 音を じゅんばんに）。［もういちど きく］は 何回でも
 * - 音は Web Audio の 時計で 予約する（きじゅんの ド → 1 秒後に もんだい）。光も その時刻に 合わせる。鳴っている あいだは おせない
 * - あたり：けんばんが 光る・しろが よろこぶ・バンダナに その色の しずくが 1 つ。はずれ：こたえの けんばんを そっと 光らせ、2 つの 音を 鳴らす
 * - おしまい：点・そまった バンダナ・れんぞく。けっかが 出て 0.8 秒後に track("oto")・10 もん つづけて あてたら unlock("oto")・
 *   7 もん 以上で 夢中コイン addCoins(1)（1 日 5 回まで。数は この 記録の coinDay・coinN）。それより 早く はなれたら そのとき
 * - 音を 出さない 設定の 人には、大きな［音を出して あそぶ］（自分からは 鳴らし始めない）
 * - キー：1〜8 か A S D F G H J K で こたえる・スペースで もういちど きく・Esc で とめる（箱の 中に フォーカスが あるとき）
 * - とめる：ほかの タブ・白紙の 演出・あそぶ所が 見えない・音を けした とき（［つづける］で その もんだいから）
 * - 記録は その端末だけ（localStorage の muchu-oto。{ v: 1, best: { easy, normal, hard }（10 もんの いちばん。null は 未プレイ）, streak, plays, coinDay, coinN }）
 * - コマは 回さない（光・しずく・しろの うごきは CSS）。確かめる用（手元の 画面だけ）：window.__muchuOto
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, setSound, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-oto.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number, u: string) => `${n}\u00a0${u}`;

/* ───── 音と 色（ド＝0 … たかい ド＝7。白い バンダナの 8 色と 同じ じゅん） ───── */

const NOTE = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const SAY = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "たかい ド"] as const;
const COLOR = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
/** ドット絵の 色の 字（sprites.tsx の PAL） */
const PX = "roygsbph";
/** パソコンの キー（左の けんばんから。1〜8 でも） */
const LETTERS = "asdfghjk";
const N_Q = 10;
type Level = "easy" | "normal" | "hard";
const LEVEL_IDS: readonly Level[] = ["easy", "normal", "hard"];
const ALL = [0, 1, 2, 3, 4, 5, 6, 7];
const LEVELS: Record<Level, { name: string; sub: string; pool: readonly number[]; ref: boolean; tip: string }> = {
  easy: { name: "やさしい", sub: "ド・ミ・ソ", pool: [0, 2, 4], ref: true, tip: "ド・ミ・ソの どれかが 鳴るよ" },
  normal: { name: "ふつう", sub: "8\u00a0つの 音", pool: ALL, ref: true, tip: "8\u00a0つの 音の どれかが 鳴るよ" },
  hard: { name: "むずかしい", sub: "きじゅん なし", pool: ALL, ref: false, tip: "きじゅんの ドは なし。2\u00a0つの 音も あるよ" },
};
/** 時間（秒）：鳴らし はじめ・きじゅんの ド から もんだい まで・2 つの 音の あいだ・さいごの 音から おせる まで */
const T = { lead: 0.08, ref: 1, mel: 0.6, open: 0.35 };
/** コイン：この 数 いじょう せいかいで 1 まい（1 日 max 回まで） */
const COIN = { at: 7, max: 5 };
const names = (q: readonly number[]) => q.map((n) => `${SAY[n]}（${COLOR[n]}）`).join("、");
/** ふきだしの 音の 名前（たかい ドは そう 書く。「シ・ソ」の 間では 折らない） */
const CALL = NOTE.map((n, i) => (i === 7 ? "たかい\u00a0ド" : n));
const notes = (q: readonly number[]) => q.map((n) => CALL[n]).join("\u2060・\u2060");

/* ───── その端末だけの 記録（localStorage の muchu-oto） ───── */

const KEY = "muchu-oto";
type Rec = { v: 1; best: Record<Level, number | null>; streak: number; plays: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, best: { easy: null, normal: null, hard: null }, streak: 0, plays: 0, coinDay: "", coinN: 0 };
const int = (n: unknown, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max ? n : null);
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const b = (o.best && typeof o.best === "object" ? o.best : {}) as Record<string, unknown>;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, best: { easy: int(b.easy, N_Q), normal: int(b.normal, N_Q), hard: int(b.hard, N_Q) }, streak: int(o.streak, N_Q) ?? 0, plays: int(o.plays, 1e7) ?? 0, coinDay: day, coinN: day ? (int(o.coinN, COIN.max) ?? 0) : 0 };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  // ほかの タブで 変わったとき
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── もんだい ───── */

/** まぜる（新しい 配列） */
const shuffle = <V,>(a: readonly V[]) => a.map((v) => [rand(), v] as const).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
const repeats = (a: readonly number[]) => a.filter((x, i) => i > 0 && x === a[i - 1]).length;
/** 10 もん（1 もんは 音 1 つか 2 つ）。どの 音も 1 回は 出す・同じ 音が つづかない ように */
function makeQuiz(level: Level): number[][] {
  const { pool } = LEVELS[level];
  let best: number[] = [];
  for (let k = 0; k < 40 && (!k || repeats(best)); k++) {
    const bag = level === "easy" ? [...pool, ...pool, ...pool, ...pool] : [...pool, ...shuffle(pool).slice(0, N_Q - pool.length)];
    const a = shuffle(bag).slice(0, N_Q);
    if (!k || repeats(a) < repeats(best)) best = a;
  }
  const qs = best.map((n) => [n]);
  // むずかしい：3〜4 もんは 2 つの 音（はじめの 2 もんは 1 つ）
  if (level === "hard")
    for (const i of shuffle([2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 3 + Math.floor(rand() * 2))) {
      const m = shuffle(ALL.filter((x) => x !== qs[i][0]))[0];
      qs[i] = [qs[i][0], m];
    }
  return qs;
}

/* ───── しろと バンダナ（ドット絵） ───── */

type Rows = readonly string[];
type Face = "n" | "happy" | "wow" | "sad" | "ear";
const withFace = (f: Record<number, string>): Rows => SPRITES.shiro.map((r, i) => f[i] ?? r);
const FACES: Record<Face, Rows> = {
  n: SPRITES.shiro,
  happy: withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
  wow: withFace({ 6: "kwk.kwwwwwwwwwwk.k", 7: ".k..kwkkwwwwkkwk.k", 8: "....kwkkwwwwkkwkk.", 10: "....kwhwwkkwwhwk..", 11: "...kkwwwwkkwwwwk..", 12: "..k.kwwwwwwwwwwk.." }),
  sad: withFace({ 6: "kwk.kwwwwwwwwwwks.", 7: ".k..kwwwwwwwwwwkss", 8: "....kwwkwwwwkwwk..", 9: "....kwwkwwwwkwwk..", 10: "....kwhwwkkwwhwk..", 11: "...kkwwwkwwkwwwkk." }),
  // 目を とじて、耳を すます
  ear: withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwwwkkwkkwk.." }),
};
/** しろ（はちまきは さいごに あてた 音の 色。-1 は 白） */
const shiroRows = (face: Face, band: number): Rows =>
  band < 0 ? FACES[face] : FACES[face].map((r, y) => (y < 4 || y > 6 ? r : [...r].map((ch, x) => (ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? PX[band] : ch)).join("")));

type Mark = { ok: boolean; notes: readonly number[] } | null;
/** バンダナ（ひしがた。半分の 対角 BR マス）と、10 この しずくの 場所（左上。上から 1・2・4・2・1 こ） */
const BR = 19;
const BW = BR * 2 + 1;
const SPOTS = [[0, -12], [-6, -6], [6, -6], [-9, 0], [-3, 0], [3, 0], [9, 0], [-6, 6], [6, 6], [0, 12]].map(([x, y]) => [BR + x - 2, BR + y - 2] as const);
type At = readonly [number, number];
/** しずく 1 つ（5 マスの 角を おとした 形）・2 つの 音の ときの 右下 半分・まん中の 点・光 */
const spotD = ([x, y]: At) => `M${x + 1} ${y}h3v1h1v3h-1v1h-3v-1h-1v-3h1z`;
const halfD = ([x, y]: At) => `M${x + 3} ${y + 1}h2v3h-1v1h-3v-2h1v-1h1z`;
const dotD = ([x, y]: At, dx: number, dy: number) => `M${x + dx} ${y + dy}h1v1h-1z`;
const CLOTH = (() => {
  let [fill, edge, seam] = ["", "", ""];
  for (let y = 0; y < BW; y++) {
    const h = BR - Math.abs(y - BR);
    edge += h ? `M${BR - h} ${y}h1v1h-1zM${BR + h} ${y}h1v1h-1z` : `M${BR} ${y}h1v1h-1z`;
    if (h > 0) fill += `M${BR - h + 1} ${y}h${2 * h - 1}v1h-${2 * h - 1}z`;
    if (h >= 2) for (const x of h > 2 ? [BR - h + 2, BR + h - 2] : [BR]) if ((x + y) % 2 === 0) seam += `M${x} ${y}h1v1h-1z`;
  }
  return { fill, edge, seam };
})();

/** しずくの 形を、未・はずれ・はずれの 点・光 ごとに 1 つの 道へ。あたりは 1 つずつ（色と、つく ときの 動き） */
function dropsOf(marks: readonly Mark[], cur: number) {
  const o = { wait: "", miss: "", dots: "", shine: "", got: [] as { k: number; c: string; d: string }[] };
  marks.forEach((m, k) => {
    const at = SPOTS[k];
    if (!m) o.wait += k === cur ? "" : spotD(at);
    else if (!m.ok) [o.miss, o.dots] = [o.miss + spotD(at), o.dots + dotD(at, 2, 2)];
    else {
      o.shine += dotD(at, 1, 1);
      o.got.push({ k, c: HEX[m.notes[0]], d: spotD(at) }, ...(m.notes[1] === undefined ? [] : [{ k: k + 100, c: HEX[m.notes[1]], d: halfD(at) }]));
    }
  });
  return o;
}

function Bandana({ marks, cur, fresh }: { marks: readonly Mark[]; cur: number; fresh: number }) {
  const { wait, miss, dots, shine, got } = dropsOf(marks, cur);
  const ok = marks.filter((m) => m?.ok);
  const label = ok.length ? `バンダナ：10\u00a0この うち ${ok.length}\u00a0こ そまった（${ok.map((m) => notes(m?.notes ?? [])).join("、")}）` : "まっ白な バンダナ：あてると、その 色の しずくが つく";
  return (
    <svg className="hs-oa-cloth" viewBox={`0 0 ${BW} ${BW}`} shapeRendering="crispEdges" role="img" aria-label={label}>
      <path fill="#ffffff" d={CLOTH.fill} />
      <path fill="#1f2547" d={CLOTH.edge} />
      <path fill="#c9d3e6" d={CLOTH.seam} />
      {wait && <path fill="#e6ebf3" d={wait} />}
      {miss && <path fill="#dfe4ee" d={miss} />}
      {dots && <path fill="#8a93ab" d={dots} />}
      {cur >= 0 && !marks[cur] && <path className="is-cur" fill="#ffe680" d={spotD(SPOTS[cur])} />}
      {got.map((g) => <path key={g.k} className={g.k % 100 === fresh ? "is-new" : undefined} fill={g.c} d={g.d} />)}
      {shine && <path fill="#ffffff" fillOpacity={0.75} d={shine} />}
    </svg>
  );
}

/* ───── あそびの 中身（時間と 音） ───── */

type Phase = "idle" | "listen" | "answer" | "feedback" | "held" | "result";
type Lit = { keys: readonly number[]; kind: "ref" | "right" | "show" | "tap"; n: number };
type Why = "stop" | "hidden" | "away" | "show" | "mute" | "audio";
type Result = { level: Level; score: number; run: number; better: boolean; first: boolean; record: boolean; coin: boolean };
type Ui = {
  phase: Phase; level: Level; qi: number; marks: readonly Mark[]; score: number; streak: number; need: number; picked: readonly number[];
  lit: Lit | null; miss: { key: number; n: number } | null; face: Face; band: number; say: string; beat: number; hear: boolean; fresh: number; result: Result | null; games: number;
};
const NO_MARKS: readonly Mark[] = Array.from({ length: N_Q }, () => null);
const UI0: Ui = { phase: "idle", level: "easy", qi: 0, marks: NO_MARKS, score: 0, streak: 0, need: 1, picked: [], lit: null, miss: null, face: "n", band: -1, say: "", beat: 0, hear: false, fresh: -1, result: null, games: 0 };
const HOLD: Record<Why, string> = {
  stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "あそぶ所が 見えなく なったので、とめました。",
  show: "白紙の 演出が はじまったので、とめました。", mute: "音が オフに なっています。", audio: "音の じゅんびが できませんでした。",
};
const cheerOf = (s: number) => (s === N_Q ? "ぜんぶ せいかい！ すごい 耳！" : s >= COIN.at ? `${nb(s, "もん")} せいかい！ いい 耳！` : s >= 4 ? `${nb(s, "もん")} せいかい！ あと すこし！` : `${nb(s, "もん")} せいかい。れんしゅう してみよう`);
const resultText = (r: Result) =>
  `おしまい。10\u00a0もん ちゅう ${nb(r.score, "もん")} せいかい。れんぞく ${nb(r.run, "もん")}${r.record ? "（きろく こうしん）" : ""}。${r.better ? "ベスト こうしん！" : ""}${r.coin ? "夢中コイン 1\u00a0まい。" : ""}［もういちど］で また あそべます。`;

/** seen：あそぶ所が 2 わり 以上 見えているか（IntersectionObserver の 知らせが おくれても たしかめる） */
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; seen(): boolean };
type Game = ReturnType<typeof createGame>;

function createGame(hooks: Hooks) {
  let phase: Phase = "idle";
  let level: Level = "easy";
  let qs: number[][] = [];
  let picked: number[] = [];
  let marks: Mark[] = [...NO_MARKS];
  let [qi, score, streak, run, flash, beat, games, payT, shownAt, speed] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
  let [gone, seen, silent] = [false, true, false];
  /** とめた あと：もう いちど 鳴らす（ask）か、つぎの もんだい（next） */
  let after: "ask" | "next" = "ask";
  let owe: { coin: boolean; unlock: boolean } | null = null;
  let bus: Bus | null = null;
  const timers = new Set<number>();
  const later = (ms: number, f: () => void) => {
    const t = window.setTimeout(() => (timers.delete(t), gone || f()), ms * speed);
    timers.add(t);
  };
  /** 予約した 光と 音を ぜんぶ やめる */
  const quiet = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers.clear();
    bus = (bus?.stop(), null);
  };
  const busy = () => phase === "listen" || phase === "answer" || phase === "feedback";
  const tone = (i: number) => void (getSaved().sound && playNote({ n: SCALE[i], kind: "box", v: 0.6 }));
  const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => void (getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap)));
  /** 音を 予約する 通り道（とめると 消える）と、その 時計（秒）・音が 耳に とどくまでの おくれ */
  function voice() {
    quiet();
    bus = getSaved().sound ? makeBus() : null;
    const ctx = bus?.node.context;
    const lat = ctx && "outputLatency" in ctx ? Number((ctx as AudioContext).outputLatency) || 0 : 0;
    return { base: (ctx?.currentTime ?? 0) + T.lead, lat, on: !!ctx };
  }
  const play = (v: ReturnType<typeof voice>, i: number, t: number) => v.on && playNote({ n: SCALE[i], kind: "box", v: 0.6 }, v.base + t, bus);

  /** もんだいを 鳴らす（again：もういちど きく。2 つの 音の とき、もう おした 音は そのまま） */
  function ask(again = false, tries = 0) {
    quiet();
    phase = "listen";
    if (!getSaved().sound) return stop("mute");
    if (!seen && !hooks.seen() && clock() - shownAt > 1200) return stop("away");
    // 音の じゅんびが できていない（押した すぐ あと）：少し まつ
    if (!audioReady() && !silent) return tries >= 12 ? stop("audio") : later(100, () => ask(again, tries + 1));
    const q = qs[qi];
    if (!again) picked = [];
    const v = voice();
    const ref = LEVELS[level].ref;
    const steps = [...(ref ? [{ t: 0, i: 0, ref: true }] : []), ...q.map((i, k) => ({ t: (ref ? T.ref : 0) + k * T.mel, i, ref: false }))];
    for (const s of steps) {
      play(v, s.i, s.t);
      later((T.lead + s.t + v.lat) * 1000, () => hooks.ui({ beat: ++beat, hear: true, lit: s.ref ? { keys: [0], kind: "ref", n: ++flash } : null, say: s.ref ? "これが ド（きじゅん）" : "♪ これは なにかな？" }));
    }
    later((T.lead + steps[steps.length - 1].t + T.open + v.lat) * 1000, () => {
      phase = "answer";
      hooks.ui({ phase, hear: false, lit: null, face: "n", say: picked.length ? "つぎの 音は？" : q.length > 1 ? "2\u00a0つの 音を じゅんに" : "どの 色かな？" });
      hooks.say(`${again ? "" : `だい ${nb(qi + 1, "もん")}。`}${q.length > 1 ? "2\u00a0つの 音を、じゅんばんに。" : "どの 音かな？"}`);
    });
    hooks.ui({ phase, qi, need: q.length, picked, lit: null, miss: null, hear: false, face: "ear", say: "よく きいてね…" });
  }
  function press(i: number) {
    if (gone || i < 0 || i > 7) return;
    if (phase === "idle" || phase === "result") {
      tone(i);
      const lit: Lit = { keys: [i], kind: "tap", n: ++flash };
      // けっかの あとは、ふきだしは そのまま
      hooks.ui(phase === "result" ? { lit } : { lit, band: i, face: "happy", say: getSaved().sound ? `${CALL[i]}！（${COLOR[i]}）` : "音を 出して あそぼう！" });
      return hooks.say(`${SAY[i]}（${COLOR[i]}）`);
    }
    if (phase !== "answer" || !LEVELS[level].pool.includes(i)) return;
    tone(i);
    const q = qs[qi];
    if (q[picked.length] !== i) return miss(i);
    picked = [...picked, i];
    if (picked.length < q.length) {
      hooks.ui({ picked, lit: { keys: [i], kind: "tap", n: ++flash }, say: "つぎの 音は？" });
      return hooks.say(`${SAY[i]}。つぎの 音は？`);
    }
    hit();
  }
  function hit() {
    phase = "feedback";
    const q = qs[qi];
    [score, streak] = [score + 1, streak + 1];
    run = Math.max(run, streak);
    marks = marks.map((m, k) => (k === qi ? { ok: true, notes: q } : m));
    ring("bell", 0.16, [SCALE[q[q.length - 1]] + 12], 0, 0.12);
    const yay = streak >= 3 ? `${nb(streak, "れんぞく")}！` : ["やったね！", "せいかい！", "いいね！"][Math.floor(rand() * 3)];
    hooks.ui({ phase, marks, score, streak, picked, fresh: qi, band: q[q.length - 1], face: streak >= 5 ? "wow" : "happy", lit: { keys: q, kind: "right", n: ++flash }, say: `${yay} ${notes(q)}` });
    hooks.say(`せいかい！ ${names(q)}。${streak >= 3 ? `${nb(streak, "もん")} つづけて せいかい。` : ""}`);
    later(1200, next);
  }
  function miss(i: number) {
    phase = "feedback";
    const q = qs[qi];
    streak = 0;
    marks = marks.map((m, k) => (k === qi ? { ok: false, notes: q } : m));
    // おした 音（もう 鳴った）の あとに、こたえの 音
    const v = voice();
    q.forEach((n, k) => {
      play(v, n, 0.52 + k * T.mel);
      later((T.lead + 0.52 + k * T.mel + v.lat) * 1000, () => hooks.ui({ lit: { keys: [n], kind: "show", n: ++flash } }));
    });
    hooks.ui({ phase, marks, streak, picked, miss: { key: i, n: ++flash }, lit: null, face: "sad", say: `おしい！ こたえは\u00a0${notes(q)}` });
    hooks.say(`ざんねん。こたえは ${names(q)}。`);
    later(1900 + (q.length - 1) * T.mel * 1000, next);
  }
  function next() {
    if (qi + 1 >= N_Q) return finish();
    qi++;
    ask();
  }
  /** おしまい：記録は すぐ・おねがいと ひみつと コインは けっかが 出て 0.8 秒後（pay） */
  function finish() {
    quiet();
    phase = "result";
    const rec = getRec();
    const prev = rec.best[level];
    const day = todayKey();
    const n = rec.coinDay === day ? rec.coinN : 0;
    const coin = score >= COIN.at && n < COIN.max;
    saveRec({ v: 1, best: { ...rec.best, [level]: Math.max(prev ?? 0, score) }, streak: Math.max(rec.streak, run), plays: rec.plays + 1, coinDay: coin ? day : rec.coinDay, coinN: coin ? n + 1 : rec.coinN });
    const result: Result = { level, score, run, better: prev !== null && score > prev, first: prev === null, record: run > rec.streak, coin };
    owe = { coin, unlock: run >= N_Q };
    if (score >= COIN.at) ring("box", 0.4, [0, 4, 7, 12], 0.1, 0.15);
    if (score === N_Q) ring("bell", 0.22, [12, 16, 19, 24], 0.08, 0.6);
    hooks.ui({ phase, result, hear: false, lit: null, miss: null, face: score === N_Q ? "wow" : score >= COIN.at ? "happy" : "n", say: cheerOf(score) });
    hooks.say(resultText(result));
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, 800);
  }
  function pay() {
    window.clearTimeout(payT);
    const o = owe;
    owe = null;
    if (!o) return;
    track("oto");
    if (o.unlock) unlock("oto");
    if (o.coin) addCoins(1);
  }
  /** とちゅうで やめた・はなれた ときも、れんぞくの 記録は 残す */
  function keepRun() {
    const rec = getRec();
    if (run > rec.streak) saveRec({ ...rec, streak: run });
  }
  function start(lv: Level) {
    if (gone) return;
    pay();
    keepRun();
    quiet();
    [level, qs, picked, marks] = [lv, makeQuiz(lv), [], [...NO_MARKS]];
    [qi, score, streak, run, shownAt] = [0, 0, 0, 0, clock()];
    phase = "listen";
    hooks.ui({ phase, level, qi, marks, score, streak, need: qs[0].length, picked, lit: null, miss: null, hear: false, result: null, fresh: -1, band: -1, face: "n", say: LEVELS[lv].tip, games: ++games });
    hooks.say(`${LEVELS[lv].name}、10\u00a0もん。`);
    later(1100, () => ask());
  }
  /** とめる（いま あそんで いなくても） */
  function stop(w: Why) {
    quiet();
    after = phase === "feedback" ? "next" : "ask";
    phase = "held";
    hooks.ui({ phase, hear: false, lit: null, face: "n", say: w === "mute" ? "音を 出して ね" : "とめたよ" });
    hooks.say(`${HOLD[w]}［つづける］で つづきから。`);
  }
  function resume() {
    if (phase !== "held") return;
    shownAt = clock();
    if (after === "next") next();
    else ask(true);
  }
  const onVis = () => void (document.hidden && busy() && stop("hidden"));
  const leave = () => (keepRun(), pay());
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);

  return {
    start,
    press,
    playing: () => busy() || phase === "held",
    /** もういちど きく（とめて いたら つづき） */
    replay: () => (phase === "held" ? resume() : phase === "answer" && ask(true)),
    hold: (w: Why) => busy() && (stop(w), true),
    quit() {
      if (!busy() && phase !== "held") return;
      quiet();
      keepRun();
      phase = "idle";
      [marks, picked] = [[...NO_MARKS], []];
      hooks.ui({ phase, marks, picked, score: 0, qi: 0, lit: null, miss: null, hear: false, result: null, fresh: -1, face: "n", say: "" });
      hooks.say("やめました。けんばんを おすと、音が 出ます。");
    },
    visible(v: boolean) {
      seen = v;
      if (!v && busy() && clock() - shownAt > 1200 && !hooks.seen()) stop("away");
    },
    destroy() {
      leave();
      gone = true;
      quiet();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ phase, level, qi, q: qs[qi], qs, picked, score, streak, run, after, owe, seen, timers: timers.size, bus: !!bus, rec: getRec(), ready: audioReady() }),
          start: (lv: Level) => (start(lv), qs),
          press,
          /** いまの もんだいに せいかいする・まちがえる */
          right: () => phase === "answer" && (qs[qi].slice(picked.length).forEach(press), true),
          wrong: () => phase === "answer" && (press(LEVELS[level].pool.find((n) => n !== qs[qi][picked.length]) ?? 0), true),
          /** n もん せいかい（はじめから n もん つづけて）で おしまいに する */
          end(n: number) {
            if (!busy() && phase !== "held") start(level);
            quiet();
            [score, streak, run, qi] = [n, n === N_Q ? N_Q : 0, n, N_Q - 1];
            marks = qs.map((q, k) => ({ ok: k < n, notes: q }));
            hooks.ui({ marks, score, qi });
            finish();
          },
          speed: (f: number) => (speed = f),
          silent: (b: boolean) => (silent = b),
        }
      : null,
  };
}

/* ───── 画面 ───── */

export function SecretOto() {
  const rec = useRec();
  const { sound } = useSaved();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** つぎに フォーカスを 置く ボタン（おした ボタンが 消える とき） */
  const want = useRef<"" | "replay" | "again" | "level">("");
  const replayRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const levelRef = useRef<HTMLButtonElement>(null);
  const muteRef = useRef<HTMLButtonElement>(null);
  const lastMouse = useRef(-1e9);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const g = createGame({
      ui: (p) => {
        // けっかが 出る：［もういちど きく］が 消えるので、フォーカスは［もういちど］へ
        if (p.phase === "result") {
          const a = document.activeElement;
          if (!a || a === document.body || box.contains(a)) want.current = "again";
        }
        setUi((u) => ({ ...u, ...p }));
      },
      say: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)),
      seen: () => {
        const r = box.getBoundingClientRect();
        return Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0) >= r.height * 0.2;
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => g.visible(es[es.length - 1].intersectionRatio >= 0.2), { threshold: [0, 0.2, 0.5] });
    io?.observe(box);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuOto = g.dev;
    return () => {
      off();
      io?.disconnect();
      if (DEV) delete wnd.__muchuOto;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // はじめた：箱の 下が 下の タブに かくれて いたら、上の 帯に かからない 所まで 下へ
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.games]);
  useEffect(() => {
    const w = want.current;
    if (!w) return;
    want.current = "";
    (w === "replay" ? replayRef : w === "again" ? againRef : levelRef.current ? levelRef : muteRef).current?.focus({ preventScroll: true });
  }, [ui.phase, ui.games, sound]);

  const begin = (lv: Level) => {
    primeAudio();
    want.current = "replay";
    gameRef.current?.start(lv);
  };
  // けんばん：マウスは おした とき・指と キーは click（なぞって ページを 動かした ときは 鳴らない）
  const keyDown = (e: ReactPointerEvent<HTMLButtonElement>, i: number) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    lastMouse.current = clock();
    primeAudio();
    gameRef.current?.press(i);
  };
  const keyClick = (e: ReactMouseEvent<HTMLButtonElement>, i: number) => {
    if (e.detail > 0 && clock() - lastMouse.current < 1000) return;
    primeAudio();
    gameRef.current?.press(i);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const i = /^[1-8]$/.test(k) ? Number(k) - 1 : k.length === 1 ? LETTERS.indexOf(k) : -1;
    if (i < 0 && !(g.playing() && (k === " " || k === "Escape"))) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    if (i >= 0) g.press(i);
    else if (k === " ") g.replay();
    else g.hold("stop");
  };
  const turnOn = (then: "replay" | "level") => {
    want.current = then;
    setSound(true);
  };

  const { phase } = ui;
  const playing = phase !== "idle" && phase !== "result";
  const r = ui.result;
  const pool = LEVELS[ui.level].pool;
  const say = ui.say || (sound ? "すきな 色の けんばんを おしてみて！" : "音を 出して あそぼう！");
  const mute = (then: "replay" | "level") => (
    <div className="hs-oa-mute">
      <button ref={muteRef} type="button" className="hs-oa-on" onClick={() => turnOn(then)}>
        <span className="hs-oa-tog" aria-hidden="true" />
        {"音を出して あそぶ"}
      </button>
      <p>
        <span className="keep">スマホが 消音（マナーモード）の ときは、</span>
        <span className="keep">音が 鳴らない ことが あります。</span>
      </p>
    </div>
  );

  return (
    <section className="hm-sec hs-oa" aria-labelledby="hs-oa-h">
      <div className="hm-wrap">
        <h2 id="hs-oa-h" className="hm-h2 px-title">
          ドレミ<wbr />あてっこ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"鳴った 音は、どの 色かな？"}</span>
          <span className="keep">{"耳を すまして、あててね。"}</span>
        </p>

        <div className="hs-oa-game">
          <div ref={boxRef} className="hs-oa-box" data-phase={phase} onKeyDown={onKey} onKeyUp={(e) => e.key === " " && gameRef.current?.playing() && e.preventDefault()}>
            <div className="hs-oa-hud">
              <p className="hs-oa-mode">{playing || r ? LEVELS[ui.level].name : "れんしゅう"}</p>
              {playing || r ? (
                <>
                  <p>{r ? "おしまい" : <><b>{ui.qi + 1}</b>{"\u00a0/\u00a010"}<span className="sr-only">もんめ</span></>}</p>
                  <p>{"せいかい "}<b>{ui.score}</b></p>
                </>
              ) : (
                <p className="hs-oa-tip">{sound ? "おすと 音が 出るよ" : "音を 出すと あそべるよ"}</p>
              )}
            </div>

            <div className="hs-oa-stage" data-face={ui.face}>
              <span className="hs-oa-me" aria-hidden="true">
                <Pixels rows={shiroRows(ui.face, ui.band)} size={72} />
                {ui.hear && <i key={ui.beat} className="hs-oa-beat">♪</i>}
              </span>
              <p className="hs-oa-say">{say}</p>
              <Bandana marks={ui.marks} cur={playing ? ui.qi : -1} fresh={ui.fresh} />
            </div>

            <div className="hs-oa-act">
              {r ? (
                <div className="hs-oa-res" role="group" aria-label="けっか">
                  <p className="hs-oa-res-t">{"せいかい "}<b>{r.score}</b>{"\u00a0/\u00a010"}</p>
                  <p className="hs-oa-tags">
                    {r.score === N_Q ? <em>ぜんもん せいかい！</em> : r.better ? <em>ベスト こうしん！</em> : r.first ? <em>はじめての きろく</em> : <span className="keep">{`ベスト\u00a0${rec.best[r.level] ?? r.score}\u00a0もん`}</span>}
                    <span className="keep">{`れんぞく\u00a0${r.run}${r.record ? "（きろく！）" : ""}`}</span>
                    {r.coin && <span className="hs-oa-coin">コイン +1</span>}
                  </p>
                  <button ref={againRef} type="button" className="hs-oa-big" onClick={() => begin(r.level)}>もういちど</button>
                </div>
              ) : !playing ? (
                <p className="hs-oa-hint">{sound ? "↓ レベルを えらぶと、あてっこ スタート！" : "↓ 下の スイッチで 音を 出してね"}</p>
              ) : phase === "held" && !sound ? (
                mute("replay")
              ) : (
                <>
                  <button ref={replayRef} type="button" className="hs-oa-big" aria-disabled={(phase !== "answer" && phase !== "held") || undefined} onClick={() => (primeAudio(), gameRef.current?.replay())}>
                    {phase === "held" ? "つづける" : "♪ もういちど きく"}
                  </button>
                  {ui.need > 1 && (
                    <p className="hs-oa-slots" aria-hidden="true">
                      {[ui.picked[0], ui.picked[1]].map((n, k) => (n === undefined ? <b key={k}>？</b> : <b key={k} className="is-in" style={{ "--c": HEX[n] } as CSSProperties}><span className={n === 7 ? "is-hi" : undefined}>{NOTE[n]}</span></b>))}
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="hs-oa-keys" role="group" aria-label={"8\u00a0色の けんばん（ドレミファソラシド）"}>
              {NOTE.map((nm, i) => {
                const out = playing && !pool.includes(i);
                const lit = ui.lit?.keys.includes(i) ? ui.lit : null;
                const oops = ui.miss?.key === i ? ui.miss.n : 0;
                return (
                  <button
                    key={i} type="button" className={out ? "hs-oa-key is-out" : "hs-oa-key"} style={{ "--c": HEX[i] } as CSSProperties} data-lit={lit?.kind}
                    aria-label={`${SAY[i]}（${COLOR[i]}）${out ? "：この レベルでは 鳴りません" : ""}`} aria-disabled={out || (playing && phase !== "answer") || undefined} aria-keyshortcuts={`${i + 1} ${LETTERS[i].toUpperCase()}`}
                    onPointerDown={(e) => keyDown(e, i)} onClick={(e) => keyClick(e, i)}
                  >
                    <b key={oops} className={[i === 7 && "is-hi", oops && "is-miss"].filter(Boolean).join(" ") || undefined}>{nm}</b>
                    <small aria-hidden="true">{i + 1}</small>
                    {lit && <i key={lit.n} className="hs-oa-glow" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <div className="hs-oa-foot">
              {playing ? (
                <button type="button" className="hs-oa-quit" onClick={() => ((want.current = "level"), gameRef.current?.quit())}>やめる</button>
              ) : !sound ? (
                mute("level")
              ) : (
                <div className="hs-oa-levels" role="group" aria-label={"あてっこを はじめる（1\u00a0回 10\u00a0もん）"}>
                  {LEVEL_IDS.map((id, k) => (
                    <button key={id} ref={k ? undefined : levelRef} type="button" className="hs-oa-lv" data-lv={id} onClick={() => begin(id)}>
                      <b>{LEVELS[id].name}</b>
                      <small>{LEVELS[id].sub}</small>
                      <small className="hs-oa-lv-best">{rec.best[id] === null ? "未プレイ" : `ベスト ${rec.best[id]}/10`}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="hs-oa-side">
            <p className="hs-oa-rec">
              {(rec.plays ? [`あそんだ ${nb(rec.plays, "回")}`, `れんぞく せいかい ベスト ${nb(rec.streak, "もん")}`] : ["きろく：未プレイ"]).map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
            <SoundSwitch />
            {sound && <p className="hs-oa-note"><span className="keep">音が 聞こえない ときは、</span><span className="keep">スマホの 消音（マナーモード）を 切ってね。</span></p>}
            <p className="hs-oa-kb">
              {["キーボードでも あそべます", "（1〜8 か A S D F G H J K で こたえる、", "スペースで もういちど きく、Esc で とめる）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
