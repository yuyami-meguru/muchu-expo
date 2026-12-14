"use client";

/*
 * しろの がっしょうだん（ひみつのホーム）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * ひな壇に 紙の こどもが 8 人（白い バンダナの 色＝音。前の だん：赤 ド・オレンジ レ・黄 ミ・緑 ファ／うしろの だん：水色 ソ・青 ラ・紫 シ・ピンク 高い ド）。
 * 前で しろが 指揮ぼうを もつ（おきがえの 服も そのまま）。こえは secret-gassho-voice.ts、曲は secret-gassho-songs.ts（題と 音だけ。歌詞は 出さない）
 * - こどもを おすと その 音で「あー」と うたう（口が あいて、その 色の 音符が 上がる）。おして いる あいだ のびる・いくつか おすと 和音。
 *   上の あいうえお で みんなの 口と こえが かわる。ドミソ など きれいな 和音には「わおん！」、8 人 いっしょには にじ
 * - 曲：看板の ◀ ▶ で えらぶ。［▶ きく］：その 色の こどもが じゅんに うたう（ときどき 1 人が 半拍 おくれて、ほっぺが 赤く なる）。
 *   ［しきする］：ステージ（か［♪ ふる］・スペース）を おすたびに つぎの 音（はやさは あなた しだい。おして いる あいだ のびる）。［ハモる］：2 つ 上の 音も いっしょに
 * - ［りんしょう］2・3・4 ぶ：かえるのうたを、ひな壇を グループに 分けて 2 小節ずつ おくれて 歌う（看板の 下の 線に、どの グループが どこを 歌って いるか）
 * - しろを おすと（なにも 歌って いない とき）：みんなで ドレミファソラシド → ジャーン（かくれた しかけ）
 * - ごほうび（どれも 字が 出て 0.8 秒後。それより 早く はなれたら その とき）：1 きょく さいごまで（きく・しきする・りんしょう）うたうたびに track("gassho")・
 *   はじめて さいごまで うたった 曲は 夢中コイン addCoins(1)（曲ごとに 1 回）・りんしょうを さいごまで → ひみつ unlock("gassho")
 * - 音を 出さない 人にも、口と 音符は 動く（［音を出して うたう］を 大きく 出す）
 * - 止める：ほかの タブ・白紙の 演出・あそぶ所から 遠く はなれた とき・Esc・［とめる］（こえも ぜんぶ 止める）
 * - 記録は その端末だけ（localStorage の muchu-gassho。{ v: 1, sung: [さいごまで うたった 曲の id], round: りんしょうを さいごまで きいたか }）。残せない ブラウザでも あそべる
 * - キー：1〜8 か A S D F G H J K で こども（おして いる あいだ のびる）・スペースで しきする・Esc で 止める（箱の 中に フォーカスが ある とき）
 * - 確かめる用（手元の 画面だけ）：window.__muchuGassho（peek・play(曲, listen|conduct|round, ぶ)・finish・voices・tap・sing・make＝こえを OfflineAudioContext で 作る）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { DressedShiro } from "./secret-shiro";
import { beatsOf, GROUPS, MIDI, ROUND, SONG_IDS, SONGS, third, type Song } from "./secret-gassho-songs";
import { createChoir, VOWELS, type Choir, type Vowel } from "./secret-gassho-voice";
import { audioReady, makeBus, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, setSound, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-gassho.css";

const DEV = process.env.NODE_ENV !== "production";
/** 時計（秒） */
const clock = () => performance.now() / 1000;
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;

/* ───── 8 人の こども（0＝ド … 7＝高い ド。白い バンダナの 8 色と 同じ じゅん） ───── */

const NOTE = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const SAY = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "たかい ド"] as const;
const COLOR = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const KANA: Record<Vowel, string> = { a: "あ", i: "い", u: "う", e: "え", o: "お" };
const LETTERS = "asdfghjk";
/** ひな壇の 列（左から 0〜3）。右の 2 列は 左右を かえす（バンダナの はしが 外がわへ） */
const colOf = (k: number) => k % 4;
const flipped = (k: number) => colOf(k) >= 2;
const panOf = (k: number) => (colOf(k) - 1.5) * 0.3;
const KID_STYLE = HEX.map((c, k) => ({ "--c": c, gridRow: k >= 4 ? 1 : 2, gridColumn: colOf(k) + 1 }) as CSSProperties);
const NOTE_STYLE = HEX.map((c) => ({ "--n": c }) as CSSProperties);

/** こどもの ドット絵（18 × 18。しろと 同じ 形で、顔は まん中＝x 10。c は バンダナ＝currentColor、d は その かげ。口は 別に かく） */
const KID = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kcccccccccccccck.",
  "kcckdddddddddddk..",
  "kck.kwwwwwwwwwwk..",
  ".k..kwwkwwwwkwwk..",
  "....kwwkwwwwkwwk..",
  "....kwpwwwwwwpwk..",
  "....kwwwwwwwwwwk..",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "......k....k......",
  "......k....k......",
  ".....kk....kk.....",
];
function rowsD(chs: string) {
  let d = "";
  KID.forEach((r, y) => {
    for (let x = 0; x < r.length; ) {
      let n = 0;
      while (chs.includes(r[x + n] ?? "?")) n++;
      if (n) d += `M${x} ${y}h${n}v1h-${n}z`;
      x += n || 1;
    }
  });
  return d;
}
const KID_D = { k: rowsD("k"), w: rowsD("w"), l: rowsD("l"), c: rowsD("cd"), d: rowsD("d"), p: rowsD("p") };
const FLIP = "matrix(-1 0 0 1 18 0)";
/** 口（顔の まん中・上から 10 だんめ から。"" は とじた 口） */
const MOUTH: Record<Vowel | "", string> = {
  "": "M-1 0h2v1h-2z",
  a: "M-2 0h4v3h-4z",
  i: "M-2 0h4v1h-4z",
  u: "M-1 0h2v2h-2z",
  e: "M-2 0h4v2h-4z",
  o: "M-1 0h2v1h1v1h-1v1h-2v-1h-1v-1h1z",
};
/** 紙ふぶき（色・よこの 場所・おくれ） */
const FUBUKI = [0, 4, 2, 6, 1, 5, 3, 7, 2, 0, 6, 4].map((c, k) => ({ "--c": HEX[c], "--x": `${(k * 41 + 7) % 96}%`, "--d": `${(k % 4) * 90}ms` }) as CSSProperties);

/** きれいな 和音（ドミソ など 3 度 かさね。高い ドは ドと 同じ。シレファは のぞく） */
function isChord(on: readonly number[]) {
  const pc = [...new Set(on.map((k) => k % 7))].sort().join("");
  return on.length >= 3 && [0, 1, 2, 3, 4, 5].some((r) => [r, (r + 2) % 7, (r + 4) % 7].sort().join("") === pc);
}
/** りんしょうで b 拍目に 歌って いる グループの 数 */
const singing = (b: number, P: number, B: number) => Array.from({ length: P }, (_, p) => b >= p * ROUND.lag && b < p * ROUND.lag + B).filter(Boolean).length;
/** しきする ときの 音（休みを とばす） */
function conductNotes(song: number) {
  let note = 0;
  return SONGS[song].steps.flatMap(([deg, beats]) => (deg >= 0 ? [{ deg, beats, note: note++ }] : []));
}

/* ───── その端末だけの 記録（localStorage の muchu-gassho） ───── */

const KEY = "muchu-gassho";
type Rec = { v: 1; sung: readonly string[]; round: boolean };
const NO_REC: Rec = { v: 1, sung: [], round: false };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as unknown;
    if (!o || typeof o !== "object") return NO_REC;
    const { sung, round } = o as Record<string, unknown>;
    // 知らない 曲・2 つめは すてる（ならびは 曲の じゅん）
    return { v: 1, sung: Array.isArray(sung) ? SONG_IDS.filter((id) => sung.includes(id)) : [], round: round === true };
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

/* ───── あそびの 中身（時間と こえ） ───── */

type Mode = "free" | "listen" | "conduct" | "round" | "show";
type Phase = "idle" | "wait" | "count" | "play" | "end";
type Parts = 2 | 3 | 4;
/** しろ：休む・ふる（1 拍）・見まもる・おじぎ・よろこぶ・あれ？ */
type Act = "rest" | "beat" | "watch" | "bow" | "yay" | "huh";
type Why = "stop" | "hidden" | "away" | "show";
/** 曲の 1 音（だれが・何の 音を・何拍目から・何拍）。t と d は 秒 */
type Ev = { i: number; kids: readonly number[]; deg: number; beat: number; beats: number; t: number; d: number; part: number; note: number; harm: boolean; late: boolean; poly: number; pan: number; skip: boolean; seen: boolean };
type Ui = {
  mode: Mode; phase: Phase; song: number; vowel: Vowel; harmo: boolean; parts: Parts;
  /** こどもごとの 歌って いる 印（0＝だまって いる）・音符（[番号, 色]）・ほっぺが 赤い 子 */
  sing: readonly number[]; fl: readonly (readonly [number, number])[]; blush: number;
  /** いまの 音（きく・しきする）・グループごとの いまの 拍（りんしょう。-1＝歌って いない） */
  pos: number; heads: readonly number[];
  act: Act; beat: number; say: string; wow: number; all: number; burst: number; games: number; touched: boolean;
};
const ZERO8: readonly number[] = [0, 0, 0, 0, 0, 0, 0, 0];
const UI0: Ui = {
  mode: "free", phase: "idle", song: 0, vowel: "a", harmo: false, parts: 3, sing: ZERO8, fl: ZERO8.map(() => [0, 0] as const), blush: -1,
  pos: -1, heads: [], act: "rest", beat: 0, say: "", wow: 0, all: 0, burst: 0, games: 0, touched: false,
};
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "ステージから はなれたので、とめました。", show: "白紙の 演出が はじまったので、とめました。" };
/** 先に よやくする 秒・見まわる 間（ミリ秒）・音と 音の すきま（秒） */
const LOOK = 0.2;
const TICK = 30;
const GAP = 0.05;
const songOf = (mode: Mode, song: number): Song => SONGS[mode === "round" ? ROUND.song : song];

type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Game = ReturnType<typeof createGame>;

function createGame(hooks: Hooks) {
  let mode: Mode = "free";
  let phase: Phase = "idle";
  let song = 0;
  let harmo = false;
  let parts: Parts = 3;
  let vowel: Vowel = "a";
  let gone = false;
  let live: { bus: Bus; choir: Choir } | null = null;
  /* 曲：音の 一覧・つぎに よやくする 番号・はじまり（clock の 秒）・おわり・1 拍（秒）・音の 時計との ずれ・耳に とどく おくれ */
  let evs: Ev[] = [];
  let next = 0;
  let t0 = 0;
  let endT = 0;
  let spb = 0.5;
  let off = 0;
  let lat = 0;
  let synced = false;
  let lastBeat = -1;
  let runN = 0;
  let tickT = 0;
  let payT = 0;
  /* 画面へ 出す 数（ふえると 動きが はじまる） */
  let beat = 0;
  let flN = 0;
  let wow = 0;
  let all = 0;
  let burst = 0;
  let games = 0;
  let vseq = 0;
  let lastKid = 4;
  /* 曲で 歌って いる 子・自由に おして いる 数（子ごと）・音符 */
  const songSing = [0, 0, 0, 0, 0, 0, 0, 0];
  const freeN = [0, 0, 0, 0, 0, 0, 0, 0];
  const freeId = [0, 0, 0, 0, 0, 0, 0, 0];
  let fl: (readonly [number, number])[] = ZERO8.map(() => [0, 0] as const);
  let pos = -1;
  let heads: number[] = [];
  /** 自由に おして いる 指・キー（どの 子の どの こえ） */
  const holds = new Map<string, { kid: number; vid: string }>();
  let chordSeen = "";
  /* しきする：音の 一覧・つぎの 音・いま のびて いる こえ・おした 間から はかった 1 拍・おして いるか */
  let cList = conductNotes(0);
  let cIdx = 0;
  let cur: { vids: string[]; kids: number[]; until: number; n: number } | null = null;
  let lastTap = 0;
  let tapSpb = 0.5;
  let pressing = false;
  const owe = { track: 0, unlock: false, coins: 0 };
  const timers = new Set<number>();
  /** ちょんと おした こえの おわり（曲を 止めても 消さない） */
  const tapTimers = new Set<number>();
  const later = (ms: number, f: () => void) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      if (!gone) f();
    }, Math.max(0, ms));
    timers.add(t);
    return t;
  };
  const clearTimers = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers.clear();
  };

  /* こえ（音を 出す 人だけ。止めると 通り道ごと とじて、つぎに 歌う ときに 作り直す） */
  function choir(): Choir | null {
    if (gone || !getSaved().sound) return null;
    if (!live) {
      const bus = makeBus();
      if (!bus) return null;
      live = { bus, choir: createChoir(bus.node.context, bus.node, vowel) };
    }
    return live.choir;
  }
  function hush() {
    synced = false;
    if (!live) return;
    live.choir.kill();
    live.bus.stop();
    live = null;
  }
  /** 曲の こえ：音が 出せる ときだけ。曲の 時計（clock）と 音の 時計（AudioContext）を あわせる */
  function songChoir(now: number): Choir | null {
    const c = audioReady() ? choir() : null;
    if (!c) synced = false;
    else if (!synced) {
      const ac = c.ctx as AudioContext;
      off = c.ctx.currentTime - now;
      lat = Math.min(0.3, Number(ac.outputLatency) || Number(ac.baseLatency) || 0);
      synced = true;
    }
    return c;
  }

  /* 画面へ（自由に おした 子と 曲の 子を あわせる） */
  const merged = () => songSing.map((s, k) => s || (freeN[k] ? freeId[k] : 0));
  function float(k: number, c: number) {
    fl = fl.map((x, j) => (j === k ? ([++flN, c] as const) : x));
  }

  /* ───── 自由に うたう ───── */

  function down(key: string, kid: number, loud = true) {
    if (gone || holds.has(key)) return;
    const vid = `f${++vseq}`;
    holds.set(key, { kid, vid });
    lastKid = kid;
    const c = choir();
    if (c) {
      c.free(holds.size);
      c.sing(vid, MIDI[kid], c.ctx.currentTime, { pan: panOf(kid) });
    }
    freeN[kid]++;
    freeId[kid] = vseq;
    float(kid, kid);
    // きれいな 和音・8 人 いっしょ
    const held = freeN.flatMap((n, k) => (n ? [k] : []));
    const set = held.join("");
    const p: Partial<Ui> = { sing: merged(), fl, touched: true };
    if (set !== chordSeen && held.length === 8) Object.assign(p, { all: ++all, act: "yay", say: "ぜんいん いっしょ！" });
    else if (set !== chordSeen && isChord(held)) Object.assign(p, { wow: ++wow, act: "yay", say: "きれいな わおん！" });
    else if (phase === "idle") Object.assign(p, { act: "beat", beat: ++beat, say: `${SAY[kid]}♪ ${KANA[vowel]}ー` });
    chordSeen = set;
    hooks.ui(p);
    if (loud && phase === "idle") hooks.say(`${SAY[kid]}（${COLOR[kid]}）`);
  }
  function up(key: string) {
    const h = holds.get(key);
    if (!h) return;
    holds.delete(key);
    live?.choir.release(h.vid);
    live?.choir.free(holds.size);
    freeN[h.kid] = Math.max(0, freeN[h.kid] - 1);
    chordSeen = freeN.flatMap((n, k) => (n ? [k] : [])).join("");
    if (!gone) hooks.ui({ sing: merged() });
  }
  /** ちょんと おした（キーの Enter・指で すぐ はなした）：みじかく うたう */
  function tap(kid: number, ms = 480, loud = true) {
    const key = `t${++vseq}`;
    down(key, kid, loud);
    const t = window.setTimeout(() => {
      tapTimers.delete(t);
      up(key);
    }, ms);
    tapTimers.add(t);
  }
  const upAll = (pre = "") => [...holds.keys()].filter((k) => k.startsWith(pre)).forEach((k) => up(k));

  /* ───── 曲（きく・りんしょう・しろの しかけ） ───── */

  function build(kind: "listen" | "round", s: Song): Ev[] {
    const P = kind === "round" ? parts : 1;
    const B = beatsOf(s);
    const out: Ev[] = [];
    const add = (kids: readonly number[], deg: number, at: number, beats: number, part: number, note: number, harm: boolean) =>
      out.push({
        i: 0, kids, deg, beat: at, beats, t: at * spb, d: Math.max(0.12, beats * spb - GAP), part, note, harm, late: false, skip: false, seen: false,
        poly: kind === "round" ? singing(at, P, B) : 1, pan: kids.reduce((a, k) => a + panOf(k), 0) / kids.length,
      });
    for (let p = 0; p < P; p++) {
      let at = kind === "round" ? p * ROUND.lag : 0;
      let note = 0;
      for (const [deg, beats] of s.steps) {
        if (deg >= 0) {
          add(kind === "round" ? GROUPS[parts][p] : [deg], deg, at, beats, p, note, false);
          if (kind === "listen") add([third(deg)], third(deg), at, beats, p, note, true);
          note++;
        }
        at += beats;
      }
    }
    // ときどき 1 人が 半拍 おくれる（きく ときだけ。1 拍 より 長い 音で、前の 音と ちがう 子）
    if (kind === "listen" && rand() < 0.4) {
      const mel = out.filter((e) => !e.harm);
      const can = mel.filter((e, j) => j >= 3 && j < mel.length - 4 && e.beats >= 1 && mel[j - 1].deg !== e.deg);
      const e = can[Math.floor(rand() * can.length)];
      if (e) Object.assign(e, { late: true, t: e.t + spb / 2, d: Math.max(0.12, e.d - spb / 2) });
    }
    out.sort((x, y) => x.t - y.t || Number(x.harm) - Number(y.harm));
    out.forEach((e, i) => (e.i = i));
    return out;
  }
  /** しろの しかけ：ドレミファソラシド と のぼって、ドミソド で ジャーン（秒で 書く） */
  function showEvents(): Ev[] {
    const ev = (k: number, t: number, d: number, poly: number, i: number): Ev => ({ i, kids: [k], deg: k, beat: t, beats: d, t, d, part: 0, note: i, harm: false, late: false, poly, pan: panOf(k), skip: false, seen: false });
    return [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ev(k, k * 0.12, 0.17, 2, k)), ...[0, 2, 4, 7].map((k, j) => ev(k, 1.02, 1.5, 4, 8 + j))];
  }

  function begin(kind: "listen" | "round" | "show", n?: Parts, tries = 0) {
    if (gone) return;
    if (!tries) {
      halt();
      if (n) parts = n;
      mode = kind;
    }
    // 音を 出す 人は、音の じゅんびが できるまで 少し まつ（1 秒 まっても だめなら、口と 音符だけ）
    if (getSaved().sound && !audioReady() && tries < 10) {
      if (!tries) {
        phase = "wait";
        hooks.ui({ mode, phase, parts, act: "watch", say: "じゅんび ちゅう…" });
      }
      later(100, () => {
        if (phase === "wait" && mode === kind) begin(kind, n, tries + 1);
      });
      return;
    }
    const s = songOf(kind, song);
    spb = kind === "show" ? 1 : 60 / s.bpm;
    evs = kind === "show" ? showEvents() : build(kind, s);
    endT = evs.reduce((m, e) => Math.max(m, e.t + e.d), 0);
    next = 0;
    lastBeat = -1;
    pos = -1;
    heads = kind === "round" ? Array<number>(parts).fill(-1) : [];
    runN++;
    songSing.fill(0);
    const now = clock();
    synced = false;
    const c = songChoir(now);
    // かけ声：さん、はい！（2 拍。しろが ぼうを ふる）
    t0 = now + (kind === "show" ? 0.08 : 0.3 + 2 * spb);
    if (kind !== "show")
      for (let k = 0; k < 2; k++) {
        const tk = t0 - (2 - k) * spb;
        c?.tick(tk + off, k === 1);
        later((tk - now + lat) * 1000, () => hooks.ui({ act: "beat", beat: ++beat, say: k ? "はい！" : "さん、" }));
      }
    phase = "count";
    const title = kind === "round" ? `かえるのうたの りんしょう（${nb(parts, "ぶ")}）` : `『${s.title}』`;
    hooks.ui({
      mode, phase, parts, pos, heads, sing: merged(), blush: -1, act: kind === "show" ? "yay" : "watch", say: kind === "show" ? "みんなで せーの！" : title,
      ...(kind === "show" ? {} : { games: ++games }),
    });
    if (kind === "round") hooks.say(`${title}。1\u00a0ばんの グループから じゅんに、2\u00a0小節ずつ おくれて 入ります。`);
    else if (kind === "listen") hooks.say(`${title}を うたいます。`);
    loop();
  }
  /** 曲を 見まわる（よやく・口・音符・ぼう。30 ミリ秒ごと。曲の あいだだけ） */
  function loop() {
    if (gone || (phase !== "count" && phase !== "play")) return;
    const now = clock();
    const c = songChoir(now);
    while (next < evs.length && t0 + evs[next].t < now + LOOK) {
      const e = evs[next++];
      e.skip = e.harm && !harmo;
      if (e.skip || !c) continue;
      const at = t0 + e.t + off;
      if (at < c.ctx.currentTime - 0.05) continue;
      c.sing(`s${runN}-${e.i}`, MIDI[e.deg], at, { dur: e.d, v: e.harm ? 0.7 : 1, poly: harmo && mode === "listen" ? 2 : e.poly, pan: e.pan });
    }
    const tv = now - lat - t0;
    const p: Partial<Ui> = {};
    if (phase === "count" && tv >= 0) {
      phase = "play";
      p.phase = phase;
      if (mode === "listen") p.say = `♪ ${songOf(mode, song).title}`;
      if (mode === "round") p.say = "1\u00a0ばんから！";
    }
    const sing = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < next; i++) {
      const e = evs[i];
      if (e.skip || tv < e.t) continue;
      if (tv < e.t + e.d) for (const k of e.kids) sing[k] = e.i + 1;
      if (e.seen) continue;
      // 音が 出た ところ：音符・いまの 場所・グループの 入り・おくれた 子
      e.seen = true;
      float(e.kids[e.note % e.kids.length], e.deg);
      p.fl = fl;
      if (e.harm) continue;
      if (mode === "round") {
        heads = heads.map((h, j) => (j === e.part ? e.beat - e.part * ROUND.lag : h));
        p.heads = heads;
        if (e.note === 0 && e.part > 0) {
          Object.assign(p, { act: "watch", say: `${nb(e.part + 1, "ばん")}、どうぞ！` });
          hooks.say(`${nb(e.part + 1, "ばん")}の グループが うたいはじめました。`);
        }
      } else if (mode !== "show") p.pos = pos = e.note;
      if (e.late) {
        Object.assign(p, { blush: e.kids[0], act: "huh", say: `あれれ？ ${COLOR[e.deg]}の 子が おくれちゃった` });
        later(1800, () => hooks.ui({ blush: -1 }));
      }
    }
    // りんしょう：さいごまで 歌った グループの 線を けす
    if (mode === "round") {
      const B = beatsOf(songOf(mode, song));
      const h2 = heads.map((h, j) => (h >= 0 && tv >= (j * ROUND.lag + B) * spb ? -1 : h));
      if (h2.some((h, j) => h !== heads[j])) {
        heads = h2;
        p.heads = heads;
      }
    }
    if (sing.some((x, k) => x !== songSing[k])) {
      sing.forEach((x, k) => (songSing[k] = x));
      p.sing = merged();
    }
    // しろの ぼう（1 拍ごと）
    const bn = Math.floor(tv / spb);
    if (mode !== "show" && tv >= 0 && bn !== lastBeat) {
      lastBeat = bn;
      p.beat = ++beat;
      p.act ??= "beat";
    }
    if (Object.keys(p).length) hooks.ui(p);
    if (tv > endT + 0.25) return finish();
    tickT = later(TICK, loop);
  }

  /** おしまい：記録は すぐ・ごほうびは 字が 出て 0.8 秒後（pay）。しろと みんなが おじぎして、はくしゅ */
  function finish() {
    window.clearTimeout(tickT);
    const kind = mode;
    phase = "end";
    endCur(false);
    songSing.fill(0);
    if (kind === "show") {
      hooks.ui({ phase, sing: merged(), act: "yay", say: "ジャーン♪", all: ++all });
      later(1400, idle);
      return;
    }
    const s = songOf(kind, song);
    const rec = getRec();
    const first = !rec.sung.includes(s.id);
    saveRec({ v: 1, sung: first ? SONG_IDS.filter((id) => id === s.id || rec.sung.includes(id)) : rec.sung, round: rec.round || kind === "round" });
    owe.track++;
    if (first) owe.coins++;
    if (kind === "round") owe.unlock = true;
    const c = live?.choir;
    c?.clap(c.ctx.currentTime + 0.25);
    const say = kind === "round" ? "りんしょう、さいごまで！ ブラボー！" : kind === "conduct" ? "すてきな しきしゃさん！ ブラボー！" : "ブラボー！ はくしゅ〜！";
    hooks.ui({ phase, sing: merged(), pos: -1, heads: [], act: "bow", say, burst: ++burst, blush: -1 });
    hooks.say(`${kind === "round" ? `かえるのうたの りんしょう（${nb(parts, "ぶ")}）` : `『${s.title}』`}を さいごまで うたいました。${first ? "はじめての 曲です。" : ""}`);
    payLater();
    later(3500, () => {
      if (phase === "end") idle();
    });
  }
  function idle() {
    mode = "free";
    phase = "idle";
    hooks.ui({ mode, phase, act: "rest", say: "", pos: -1, heads: [], sing: merged() });
  }
  /** 曲を やめる（こえを 止める ときは hush も） */
  function halt() {
    window.clearTimeout(tickT);
    clearTimers();
    endCur(false);
    evs = [];
    songSing.fill(0);
  }
  function payLater() {
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, 800);
  }
  function pay() {
    window.clearTimeout(payT);
    const o = { ...owe };
    owe.track = 0;
    owe.unlock = false;
    owe.coins = 0;
    for (let i = 0; i < o.track; i++) track("gassho");
    if (o.unlock) unlock("gassho");
    if (o.coins) addCoins(o.coins);
  }

  /* ───── しきする（おすたびに つぎの 音） ───── */

  function conduct() {
    if (gone) return;
    upAll();
    halt();
    hush();
    mode = "conduct";
    phase = "play";
    cList = conductNotes(song);
    cIdx = 0;
    lastTap = 0;
    pressing = false;
    tapSpb = 60 / SONGS[song].bpm;
    pos = -1;
    runN++;
    hooks.ui({ mode, phase, pos, heads: [], sing: merged(), act: "watch", say: "ステージを おすたびに、つぎの 音！", games: ++games, blush: -1 });
    hooks.say(`しきする：『${SONGS[song].title}』。ステージか［ふる］か スペースを おすたびに、つぎの 音を うたいます。ぜんぶで ${nb(cList.length, "音")}。`);
  }
  /** のびて いる こえを おわらせる（fin：さいごの 音なら、おしまいへ） */
  function endCur(fin = true) {
    if (!cur) return;
    const c = cur;
    cur = null;
    for (const v of c.vids) live?.choir.release(v);
    for (const k of c.kids) songSing[k] = 0;
    if (gone) return;
    hooks.ui({ sing: merged() });
    if (fin && mode === "conduct" && phase === "play" && cIdx >= cList.length) later(300, finish);
  }
  function wave(press: boolean) {
    if (gone || mode !== "conduct" || phase !== "play" || cIdx >= cList.length) return;
    const now = clock();
    // おした 間で はやさを はかる（1 拍の 秒。少しずつ あわせる）
    if (lastTap) tapSpb = Math.min(1.4, Math.max(0.16, tapSpb * 0.6 + ((now - lastTap) / cList[cIdx - 1].beats) * 0.4));
    lastTap = now;
    endCur(false);
    pressing = press;
    const n = cList[cIdx++];
    const kids = harmo ? [n.deg, third(n.deg)] : [n.deg];
    const vids = kids.map((_, j) => `c${runN}-${cIdx}-${j}`);
    const c = choir();
    if (c) kids.forEach((k, j) => c.sing(vids[j], MIDI[k], c.ctx.currentTime, { v: j ? 0.7 : 1, poly: kids.length, pan: panOf(k) }));
    // 音の 長さ：はかった はやさで（おして いる あいだは のびる）
    const nat = Math.min(2.2, Math.max(0.22, n.beats * tapSpb * 0.92));
    cur = { vids, kids, until: now + nat, n: cIdx };
    for (const k of kids) songSing[k] = 100 + cIdx;
    float(n.deg, n.deg);
    pos = n.note;
    const left = cList.length - cIdx;
    hooks.ui({ sing: merged(), fl, pos, act: "beat", beat: ++beat, say: left ? (cIdx % 8 === 0 ? "いいね！ その ちょうし" : `♪ ${SAY[n.deg]}`) : "さいごの 音！ ながーく" });
    const mine = cIdx;
    later(nat * 1000, () => {
      if (cur?.n === mine && !pressing) endCur();
    });
    // おしっぱなしでも 4 秒で おわり
    later(4000, () => {
      if (cur?.n === mine) endCur();
    });
  }
  function unwave() {
    pressing = false;
    if (cur && clock() >= cur.until) endCur();
  }

  /* ───── 止める ───── */

  /** 止める（歌って いた ときだけ 字を 出す） */
  function stop(why: Why) {
    upAll();
    const was = phase === "wait" || phase === "count" || phase === "play";
    halt();
    hush();
    if (phase === "idle") return false;
    mode = "free";
    phase = "idle";
    hooks.ui({ mode, phase, act: "rest", say: was && why === "stop" ? "とめたよ" : "", pos: -1, heads: [], sing: merged(), blush: -1 });
    if (was) hooks.say(`${HOLD[why]}${why === "stop" ? "" : "［▶ きく］などで、また はじめから うたえます。"}`);
    return was;
  }
  const onVis = () => {
    if (document.hidden) stop("hidden");
  };
  const onBlur = () => upAll();
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);
  window.addEventListener("blur", onBlur);

  return {
    down,
    up,
    upAll,
    tap,
    wave,
    unwave,
    stop,
    busy: () => phase === "wait" || phase === "count" || phase === "play",
    listen: () => begin("listen"),
    round: (n: Parts) => begin("round", n),
    conduct,
    /** しろを おした：なにも 歌って いない ときは みんなで ジャーン */
    shiro() {
      if (phase === "idle") begin("show");
      else if (mode !== "conduct" && phase !== "end") hooks.ui({ act: "huh", say: "しーっ。いま うたって いるよ" });
    },
    pick(d: number) {
      if (phase !== "idle" && phase !== "end") return;
      song = (song + d + SONGS.length) % SONGS.length;
      hooks.ui({ song, pos: -1 });
      hooks.say(`${nb(song + 1, "きょく")}め：${SONGS[song].title}`);
    },
    vowel(v: Vowel) {
      vowel = v;
      live?.choir.setVowel(v);
      hooks.ui({ vowel: v });
      hooks.say(`こえを「${KANA[v]}」に しました。`);
      // しずかな ときは、さいごに おした 子が その こえで 少し うたう
      if (phase === "idle" && !holds.size) tap(lastKid, 520, false);
    },
    harm() {
      harmo = !harmo;
      hooks.ui({ harmo, ...(phase === "idle" ? { act: "yay" as Act, say: harmo ? "ハモるよ！ 2\u00a0つ 上の 音も いっしょ" : "ハモるの、おしまい" } : {}) });
      hooks.say(harmo ? "ハモる：オン。曲の 音の 2\u00a0つ 上の 音も いっしょに うたいます。" : "ハモる：オフ。");
    },
    /** 音を 出さない ように なった：こえだけ 止める（口と 音符は そのまま） */
    mute: hush,
    visible(v: boolean) {
      if (!v) stop("away");
    },
    destroy() {
      pay();
      upAll();
      halt();
      hush();
      gone = true;
      tapTimers.forEach((t) => window.clearTimeout(t));
      tapTimers.clear();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", pay);
      window.removeEventListener("blur", onBlur);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ mode, phase, song: SONGS[song].id, vowel, harmo, parts, next, evs: evs.length, late: evs.find((e) => e.late)?.i ?? -1, cIdx, cLen: cList.length, voices: live?.choir.count() ?? 0, holds: holds.size, timers: timers.size, live: !!live, lat, owe: { ...owe }, rec: getRec(), ready: audioReady() }),
          /** 曲を はじめる（id・listen|conduct|round・ぶ） */
          play(id: string, kind: "listen" | "conduct" | "round" = "listen", n: Parts = 3) {
            const i = SONG_IDS.indexOf(id);
            if (i >= 0) song = i;
            hooks.ui({ song });
            if (kind === "conduct") conduct();
            else begin(kind, n);
            return mode;
          },
          /** いまの 曲を さいごまで うたった ことに する */
          finish() {
            if (mode === "conduct") cIdx = cList.length;
            if (phase === "count" || phase === "play") finish();
            return phase;
          },
          voices: () => live?.choir.count() ?? 0,
          tap: () => {
            wave(false);
            return cIdx;
          },
          sing: (k: number, ms = 600) => tap(k, ms),
          /** こえの 音色を 手元で はかる 用（OfflineAudioContext で 作る） */
          make: createChoir,
        }
      : null,
  };
}

/* ───── 曲の 線（看板の 下。音の 高さと 長さ。いまの 所に 線） ───── */

const SCORES = SONGS.map((s) => {
  const by = new Map<number, string>();
  const starts: number[] = [];
  const ends: number[] = [];
  let b = 0;
  for (const [deg, beats] of s.steps) {
    if (deg >= 0) {
      by.set(deg, `${by.get(deg) ?? ""}M${b} ${7 - deg}h${beats - 0.16}v1h-${beats - 0.16}z`);
      starts.push(b);
      ends.push(b + beats);
    }
    b += beats;
  }
  return { B: b, paths: [...by].sort((x, y) => x[0] - y[0]), starts, ends };
});
function Score({ song, at, heads }: { song: number; at: number; heads: readonly number[] }) {
  const { B, paths, starts, ends } = SCORES[song];
  return (
    <div className="hs-gs-score" aria-hidden="true">
      <svg viewBox={`0 0 ${B} 8`} preserveAspectRatio="none">
        {paths.map(([deg, d]) => (
          <path key={deg} d={d} fill={HEX[deg]} />
        ))}
        {at >= 0 && <rect className="hs-gs-veil" x={ends[at]} y={0} width={B - ends[at]} height={8} />}
      </svg>
      {at >= 0 && <i className="hs-gs-head" style={{ left: `${(starts[at] / B) * 100}%` }} />}
      {heads.map((h, j) =>
        h < 0 ? null : (
          <i key={j} className="hs-gs-head" data-part={j + 1} style={{ left: `${(h / B) * 100}%` }}>
            <b>{j + 1}</b>
          </i>
        ),
      )}
    </div>
  );
}

/* ───── 画面 ───── */

type Want = "" | "listen" | "conduct" | "round" | "stop" | "wave";

export function SecretGassho() {
  const rec = useRec();
  const { sound } = useSaved();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** 指で おした 子（すぐには 歌わない。うごかさずに 90 ミリ秒 たったら 歌う＝ページを 動かす 指では 鳴らない） */
  const pend = useRef(new Map<number, { k: number; x: number; y: number; t: number }>());
  /** つぎに フォーカスを 置く ボタン（おした ボタンが 消える とき） */
  const want = useRef<Want>("");
  /** さいごに 指・マウスを おした／はなした 時（その すぐ あとの click は 2 回目に しない。キーや 読み上げの click だけ 鳴らす） */
  const lastPtr = useRef(-1e9);
  const stopRef = useRef<HTMLButtonElement>(null);
  const waveRef = useRef<HTMLButtonElement>(null);
  const listenRef = useRef<HTMLButtonElement>(null);
  const conductRef = useRef<HTMLButtonElement>(null);
  const roundRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let last: Want = "listen";
    const g = createGame({
      ui: (p) => {
        if (p.mode === "listen" || p.mode === "conduct" || p.mode === "round") last = p.mode;
        // おしまい・とめた：［とめる］［ふる］が 消えるので、フォーカスは はじめた ボタンへ
        if (p.phase === "idle" || p.phase === "end") {
          const a = document.activeElement;
          if (!a || a === document.body || a.closest(".hs-gs-play")) want.current ||= last;
        }
        setUi((u) => ({ ...u, ...p }));
      },
      say: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)),
    });
    gameRef.current = g;
    const off = on((e) => {
      if (e.type === "play") g.stop("show");
    });
    // ステージから 遠く（上下 300px より 外へ）はなれたら 止める
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => g.visible(es[es.length - 1].isIntersecting), { rootMargin: "300px 0px" });
    io?.observe(box);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuGassho = g.dev;
    const pd = pend.current;
    return () => {
      off();
      io?.disconnect();
      pd.forEach((p) => window.clearTimeout(p.t));
      pd.clear();
      if (DEV) delete wnd.__muchuGassho;
      g.destroy();
      gameRef.current = null;
    };
  }, []);
  // 音を 出さない ように した：こえを 止める
  useEffect(() => {
    if (!sound) gameRef.current?.mute();
  }, [sound]);
  // はじめた：箱の 下が 画面の 下に かくれて いたら、見える 所まで
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.games]);
  useEffect(() => {
    const w = want.current;
    if (!w) return;
    want.current = "";
    const el = { stop: stopRef, wave: waveRef, listen: listenRef, conduct: conductRef, round: roundRef }[w].current;
    el?.focus({ preventScroll: true });
  }, [ui.phase, ui.mode]);

  const g = () => gameRef.current;
  const start = (kind: "listen" | "conduct" | "round", n?: Parts) => {
    primeAudio();
    const game = g();
    if (!game) return;
    want.current = kind === "conduct" ? "wave" : "stop";
    if (kind === "conduct") game.conduct();
    else if (kind === "round") game.round(n ?? 3);
    else game.listen();
  };
  const conducting = ui.mode === "conduct" && ui.phase === "play";

  // こども：マウスは おした とき。指は うごかさずに 少し たってから（ページを 動かす 指では 鳴らない）。はなすと おわり
  const kidDown = (e: ReactPointerEvent<HTMLButtonElement>, k: number) => {
    lastPtr.current = e.timeStamp;
    if (conducting || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    if (e.pointerType !== "touch") {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      g()?.down(`p${e.pointerId}`, k);
      return;
    }
    const id = e.pointerId;
    const t = window.setTimeout(() => {
      pend.current.delete(id);
      g()?.down(`p${id}`, k);
    }, 90);
    pend.current.set(id, { k, x: e.clientX, y: e.clientY, t });
  };
  const kidMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = pend.current.get(e.pointerId);
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) {
      window.clearTimeout(p.t);
      pend.current.delete(e.pointerId);
    }
  };
  const kidUp = (e: ReactPointerEvent<HTMLButtonElement>, cancel = false) => {
    lastPtr.current = e.timeStamp;
    const p = pend.current.get(e.pointerId);
    if (p) {
      window.clearTimeout(p.t);
      pend.current.delete(e.pointerId);
      if (!cancel) {
        primeAudio();
        g()?.tap(p.k);
      }
      return;
    }
    g()?.up(`p${e.pointerId}`);
  };
  // キーボードの Enter・スペース・読み上げで おした（指や マウスの すぐ あとの click は、もう 歌って いるので 何も しない）
  const fromPtr = (e: ReactMouseEvent) => e.detail !== 0 && e.timeStamp - lastPtr.current < 600;
  const kidClick = (e: ReactMouseEvent<HTMLButtonElement>, k: number) => {
    if (fromPtr(e) || conducting) return;
    primeAudio();
    g()?.tap(k);
  };
  // しきする：ステージの どこを おしても つぎの 音
  const stageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!conducting || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    g()?.wave(true);
  };
  const stageUp = () => {
    if (conducting) g()?.unwave();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const game = g();
    if (!game || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const i = /^[1-8]$/.test(k) ? Number(k) - 1 : k.length === 1 ? LETTERS.indexOf(k) : -1;
    if (i >= 0) {
      e.preventDefault();
      if (!e.repeat) {
        primeAudio();
        game.down(`k${k}`, i);
      }
    } else if (k === " " && conducting) {
      e.preventDefault();
      if (!e.repeat) {
        primeAudio();
        game.wave(true);
      }
    } else if (k === "Escape" && game.busy()) {
      e.preventDefault();
      want.current = ui.mode === "conduct" ? "conduct" : ui.mode === "round" ? "round" : "listen";
      game.stop("stop");
    }
  };
  const onKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (/^[1-8]$/.test(k) || (k.length === 1 && LETTERS.includes(k))) g()?.up(`k${k}`);
    else if (k === " " && conducting) {
      e.preventDefault();
      g()?.unwave();
    }
  };

  const { phase, mode } = ui;
  const busy = phase === "wait" || phase === "count" || phase === "play";
  const round = mode === "round" && busy;
  const songIx = round ? ROUND.song : ui.song;
  const s = SONGS[songIx];
  const done = rec.sung.includes(s.id);
  const groupOf = (k: number) => GROUPS[ui.parts].findIndex((gr) => gr.includes(k)) + 1;
  const say =
    ui.say ||
    (sound ? (ui.touched ? "きょくも うたえるよ。下の［▶ きく］を おしてね" : "こどもを おしてみて！ ながく おすと のびるよ") : "音を 出すと、みんなの うたが きこえるよ");

  return (
    <section className="hm-sec hs-gs" aria-labelledby="hs-gs-h">
      <div className="hm-wrap">
        <h2 id="hs-gs-h" className="hm-h2 px-title">
          しろの<wbr />がっしょうだん
        </h2>
        <p className="hm-lead">
          <span className="keep">{"8\u00a0色の なかまが、"}</span>
          <span className="keep">{"いっしょに うたうよ。"}</span>
        </p>

        <div className="hs-gs-game">
          <div
            ref={boxRef} className="hs-gs-box" data-mode={mode} data-phase={phase} data-vowel={ui.vowel}
            onKeyDown={onKey} onKeyUp={onKeyUp} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && g()?.upAll("k")}
          >
            <div className="hs-gs-hud" role="group" aria-label="みんなの こえ（あいうえお）">
              <span className="hs-gs-hud-t" aria-hidden="true">
                こえ
              </span>
              {VOWELS.map((v) => (
                <button key={v} type="button" className="hs-gs-vw" aria-pressed={ui.vowel === v} aria-label={`こえ「${KANA[v]}」`} onClick={() => (primeAudio(), g()?.vowel(v))}>
                  {KANA[v]}
                </button>
              ))}
            </div>

            <div className="hs-gs-stage" data-act={ui.act} data-swing={ui.beat % 2 ? "a" : "b"} onPointerDown={stageDown} onPointerUp={stageUp} onPointerCancel={stageUp}>
              <svg className="hs-gs-defs" width="0" height="0" aria-hidden="true">
                <g id="hs-gs-kid">
                  <path fill="currentColor" d={KID_D.c} />
                  <path fill="#1f2547" fillOpacity={0.3} d={KID_D.d} />
                  <path fill="#ffffff" d={KID_D.w} />
                  <path fill="#c9d3e6" d={KID_D.l} />
                  <path fill="#f8c4d6" d={KID_D.p} />
                  <path fill="#1f2547" d={KID_D.k} />
                </g>
              </svg>
              <div className="hs-gs-sign" inert={busy}>
                <button type="button" className="hs-gs-arrow" aria-label="まえの きょく" onClick={() => g()?.pick(-1)}>
                  ◀
                </button>
                <p className="hs-gs-title">
                  {round ? `りんしょう（${nb(ui.parts, "ぶ")}）` : s.title}
                  <small>{round ? s.title : done ? "✓ うたった" : `${ui.song + 1} / ${SONGS.length}`}</small>
                </p>
                <button type="button" className="hs-gs-arrow" aria-label="つぎの きょく" onClick={() => g()?.pick(1)}>
                  ▶
                </button>
              </div>
              <Score song={songIx} at={!round && busy ? ui.pos : -1} heads={round ? ui.heads : []} />
              {ui.all > 0 && <span key={`a${ui.all}`} className="hs-gs-rainbow" aria-hidden="true" />}

              <div className="hs-gs-risers" role="group" aria-label={"8\u00a0人の こども（おすと うたう）"}>
                {HEX.map((_, k) => (
                  <button
                    key={k} type="button" className="hs-gs-kid" style={KID_STYLE[k]} data-sing={ui.sing[k] ? "" : undefined} data-hi={(k === 7 && !round) || undefined}
                    data-n={round ? groupOf(k) : NOTE[k]} data-g={round ? groupOf(k) : undefined} aria-label={`${SAY[k]}（${COLOR[k]}）`} aria-keyshortcuts={`${k + 1} ${LETTERS[k].toUpperCase()}`}
                    onPointerDown={(e) => kidDown(e, k)} onPointerMove={kidMove} onPointerUp={(e) => kidUp(e)} onPointerCancel={(e) => kidUp(e, true)} onClick={(e) => kidClick(e, k)} onContextMenu={(e) => e.preventDefault()}
                  >
                    <svg viewBox="0 0 18 18" shapeRendering="crispEdges" aria-hidden="true">
                      <use href="#hs-gs-kid" transform={flipped(k) ? FLIP : undefined} />
                      <path fill="#7a2434" transform={`translate(${flipped(k) ? 8 : 10} 10)`} d={MOUTH[ui.sing[k] ? ui.vowel : ""]} />
                    </svg>
                    {ui.fl[k][0] > 0 && (
                      <i key={ui.fl[k][0]} className="hs-gs-fl" style={NOTE_STYLE[ui.fl[k][1]]} aria-hidden="true">
                        ♪
                      </i>
                    )}
                    {ui.blush === k && <i className="hs-gs-blush" aria-hidden="true" />}
                  </button>
                ))}
              </div>

              <div className="hs-gs-front">
                <button type="button" className="hs-gs-me" aria-label="しろ（しきしゃ）" onClick={() => !conducting && (primeAudio(), g()?.shiro())}>
                  <DressedShiro size={56} />
                  <i key={ui.beat} className="hs-gs-baton" aria-hidden="true" />
                </button>
                <p className="hs-gs-say">{say}</p>
              </div>
              {ui.wow > 0 && (
                <span key={`w${ui.wow}`} className="hs-gs-wow" aria-hidden="true">
                  わおん！
                </span>
              )}
              {ui.burst > 0 && (
                <span key={`b${ui.burst}`} className="hs-gs-fubuki" aria-hidden="true">
                  {FUBUKI.map((st, k) => (
                    <i key={k} style={st} />
                  ))}
                </span>
              )}
            </div>

            <div className="hs-gs-foot">
              {!sound && (
                <button type="button" className="hs-gs-on" onClick={() => setSound(true)}>
                  音を出して うたう
                </button>
              )}
              {busy ? (
                <div className="hs-gs-play">
                  {mode === "conduct" && (
                    <button
                      ref={waveRef} type="button" className="hs-gs-wave" aria-keyshortcuts="Space"
                      onPointerDown={(e) => ((lastPtr.current = e.timeStamp), (e.pointerType !== "mouse" || e.button === 0) && (primeAudio(), g()?.wave(true)))}
                      onPointerUp={(e) => ((lastPtr.current = e.timeStamp), g()?.unwave())} onPointerCancel={(e) => ((lastPtr.current = e.timeStamp), g()?.unwave())}
                      onClick={(e) => !fromPtr(e) && (primeAudio(), g()?.wave(false))}
                    >
                      ♪ ふる
                    </button>
                  )}
                  <button ref={stopRef} type="button" className="hs-gs-stop" onClick={() => ((want.current = mode === "conduct" ? "conduct" : mode === "round" ? "round" : "listen"), g()?.stop("stop"))}>
                    とめる
                  </button>
                </div>
              ) : (
                <>
                  <div className="hs-gs-acts">
                    <button ref={listenRef} type="button" className="hs-gs-big" data-k="listen" onClick={() => start("listen")}>
                      ▶ きく
                    </button>
                    <button ref={conductRef} type="button" className="hs-gs-big" data-k="conduct" onClick={() => start("conduct")}>
                      しきする
                    </button>
                    <button type="button" className="hs-gs-harm" aria-pressed={ui.harmo} onClick={() => g()?.harm()}>
                      ハモる
                    </button>
                  </div>
                  <div className="hs-gs-round" role="group" aria-label="りんしょう（かえるのうた）">
                    <span className="hs-gs-round-t" aria-hidden="true">
                      りんしょう
                    </span>
                    {([2, 3, 4] as const).map((n) => (
                      <button key={n} ref={n === ui.parts ? roundRef : undefined} type="button" className="hs-gs-rn" aria-label={`りんしょう ${nb(n, "ぶ")}`} onClick={() => start("round", n)}>
                        {nb(n, "ぶ")}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="hs-gs-side">
            <p className="hs-gs-rec">
              <span className="keep">{`うたった きょく ${rec.sung.length} / ${SONGS.length}`}</span>
              <span className="keep">{`りんしょう：${rec.round ? "さいごまで きいた！" : "未取組"}`}</span>
            </p>
            <SoundSwitch />
            {sound && (
              <p className="hs-gs-hear">
                <span className="keep">音が 聞こえない ときは、</span>
                <span className="keep">スマホの 消音（マナーモード）を 切ってね。</span>
              </p>
            )}
            <p className="hs-gs-kb">
              <span className="keep">キーボードでも あそべます</span>
              <span className="keep">（1〜8 か A S D F G H J K で うたう、</span>
              <span className="keep">しきする ときは スペース・Esc で とめる）</span>
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
