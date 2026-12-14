"use client";

/*
 * しろの コップけんばん（ひみつのホーム）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * テーブルに 同じ 白い コップが 8 こ。水の 量で 音の 高さが かわる（水が 多いほど 低い。高さの きまりは secret-koppu-songs.ts）。
 * コップの 足もとは 白い バンダナの 8 色（ド … 高い ド）。音は secret-koppu-voice.ts（たたいた ガラスの 音を Web Audio で 作る）
 * ① おとあわせ：はじめは 水が ばらばら。コップを たたくと 鳴って、下の メーターに ひくい／ぴったり／たかい。
 *    コップを ながく おす か［水を いれる］で 水が はいる（ピッチャー）・［しろが のむ］で へる（ストローで ごくごく）。
 *    ±25 セントで ぴったり（水が その コップの 色に そまって 光る＝同じ 白から、それぞれの 色へ）。ベルで めあての 音・［まとめて あわせる］で ぜんぶ
 * ② えんそう：曲を えらんで［えんそうする］：つぎの コップが 光って、上から その 色の しずくが おちてくる（コップに とどく ときが たたく とき。
 *    たたくまで まって くれる）。ずれた コップは ずれた 音の まま（おとあわせの だいじさが わかる）。［おてほん］：しろが ひいて みせる。
 *    曲の ない ときは すきに たたける（ゆびで よこに なぞると つづけて 鳴る）
 * - しかけ：2 つ いっしょに たたくと「ハモった！」（ずれて いると「にごってる？」）・同じ コップを はやく 何回も たたくと しずくが はねる・
 *   はしから はしまで なぞると にじ・いっぱいまで 入れると あふれる・のみきると「ぷはー」・しろを おすと ドレミファソラシド・
 *   すみの ちいさな コップ（ひみつの グラス）は へんな 音
 * - ごほうび（どれも 字が 出て 0.8 秒後。それより 早く はなれたら その とき）：えんそうで 1 きょく さいごまで → track("koppu")・
 *   はじめて さいごまで ひいた 曲は 夢中コイン addCoins(1)（曲ごとに 1 回）・6 きょく ぜんぶ → ひみつ unlock("koppu")
 * - 止める：ほかの タブ・白紙の 演出・コップから 遠く はなれた とき・Esc・［とめる］
 * - 記録（localStorage の muchu-koppu）：{ v: 1, levels: [8 この 水の 量 0〜1], songs: [さいごまで ひいた 曲], paid: [コインを わたした 曲] }。
 *   残せない ブラウザでも あそべる（その 画面の あいだだけ）
 * - キー：1〜8 か A S D F G H J K で たたく・9 か L で ひみつの グラス・おとあわせでは ← → で えらぶ・↑ ↓ で 水・Esc で 止める
 * - 確かめる用（手元の 画面だけ）：window.__muchuKoppu（tuneAll・autoTune・play(曲)＝自動で ひく・guide・listen・want・tap・levels・set・finish・peek）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { DressedShiro } from "./secret-shiro";
import { AIM, centsOf, hzOf, isTuned, levelOf, MAX_LV, SONG_IDS, SONGS, TARGET, TONES, TUNED, type Tone } from "./secret-koppu-songs";
import { blip, funny, gulp, pour, ring, tick } from "./secret-koppu-voice";
import { makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, setSound, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-koppu.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const NOTE = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const SAY = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "たかい ド"] as const;
const COLOR = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const KEYS = "asdfghjk";
const panOf = (i: number) => (i - 3.5) / 7;
/** ちょんと 1 回 おした ときに 入る／へる 水（どの コップでも 16 セントより 小さい＝ぴったりを とびこさない） */
const STEP = 0.007;
/** 2 つの 音の へだたり（半音）が きれいに ひびく もの（3 度・4 度・5 度・6 度・オクターブ） */
const SWEET = [3, 4, 5, 7, 8, 9, 12];
/** しろの ドレミファソラシド */
const SCALE: readonly Tone[] = [0, 1, 2, 3, 4, 5, 6, 7].map((deg, k) => ({ deg, beat: k * 0.5, beats: 0.5 }));
const JUDGE = { good: "◎", ok: "○", miss: "？" } as const;
const FUN = ["ピョーン？ へんな 音！", "ぽよよん… ふしぎな コップ", "チリリン♪ ちいさくても いい 音"] as const;
/** 紙ふぶき（色・よこの 場所・おくれ） */
const FUBUKI = [0, 4, 2, 6, 1, 5, 3, 7, 2, 0, 6, 4].map((c, k) => ({ "--c": HEX[c], "--x": `${(k * 41 + 7) % 96}%`, "--d": `${(k % 4) * 90}ms` }) as CSSProperties);

/* ───── その端末だけの 記録（localStorage の muchu-koppu） ───── */

const KEY = "muchu-koppu";
type Rec = { v: 1; levels: readonly number[]; songs: readonly string[]; paid: readonly string[] };
const NO_REC: Rec = { v: 1, levels: AIM.map(() => 0.5), songs: [], paid: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
/** はじめての 人の 水（どの コップも めあてから 0.9〜3.5 半音 ずらす。80 セントより 近い ときは やり直す） */
function messy(): number[] {
  return AIM.map((a, i) => {
    for (let k = 0; k < 12; k++) {
      const h = round3(clamp(levelOf(TARGET[i] + (rand() < 0.5 ? -1 : 1) * (0.9 + rand() * 2.6)), 0.04, MAX_LV));
      if (Math.abs(centsOf(h, i)) >= 80) return h;
    }
    return round3(clamp(a + 0.12, 0, MAX_LV));
  });
}
function readRec(): Rec {
  let o: unknown = null;
  try {
    o = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
  } catch {
    o = null;
  }
  const r = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  // 知らない 曲・2 つめは すてる（ならびは 曲の じゅん）
  const ids = (x: unknown) => (Array.isArray(x) ? SONG_IDS.filter((id) => x.includes(id)) : []);
  const l = r.levels;
  const good = Array.isArray(l) && l.length === 8 && l.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1);
  return { v: 1, levels: good ? (l as number[]).map((x) => round3(Math.min(MAX_LV, x))) : messy(), songs: ids(r.songs), paid: ids(r.paid) };
}
const getRec = () => (typeof window === "undefined" ? NO_REC : (recNow ??= readRec()));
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

/* ───── あそびの 中身 ───── */

type Tab = "tune" | "play";
type Phase = "idle" | "auto" | "count" | "song" | "end";
/** guide：あなたが ひく・demo：おてほん・bot：手元の 確かめ（自動で ひいて、ひいた ことに する）・scale：しろの ドレミ */
type Kind = "guide" | "demo" | "bot" | "scale";
type Act = "rest" | "beat" | "pour" | "drink" | "yay" | "huh" | "bow";
type Why = "stop" | "hidden" | "away" | "show" | "tab";
type Judge = keyof typeof JUDGE;
type Ui = {
  tab: Tab; phase: Phase; kind: Kind; lv: readonly number[]; sel: number; touched: boolean;
  act: Act; beat: number; say: string;
  /** コップごとの 数（ふえると、ばち・波・きらり・しずくが 出る） */
  hit: readonly number[]; spark: readonly number[]; splash: readonly number[];
  pour: number; drink: number; gulp: number; bell: number;
  song: number; idx: number; good: number; wait: boolean;
  judge: readonly [n: number, i: number, k: Judge]; harm: readonly [n: number, a: number, b: number, nice: boolean];
  burst: number; rainbow: number; secret: number; games: number;
};
const Z8: readonly number[] = [0, 0, 0, 0, 0, 0, 0, 0];
const firstOff = (lv: readonly number[], from = 0) => {
  for (let k = 0; k < 8; k++) if (!isTuned(lv[(from + k) % 8], (from + k) % 8)) return (from + k) % 8;
  return from % 8;
};
const tabOf = (lv: readonly number[]): Tab => (lv.every((h, i) => isTuned(h, i)) ? "play" : "tune");
function initUi(): Ui {
  const lv = getRec().levels;
  return {
    tab: tabOf(lv), phase: "idle", kind: "guide", lv, sel: firstOff(lv), touched: false, act: "rest", beat: 0, say: "",
    hit: Z8, spark: Z8, splash: Z8, pour: -1, drink: -1, gulp: 0, bell: 0, song: 0, idx: 0, good: 0, wait: false,
    judge: [0, 0, "ok"], harm: [0, 0, 0, false], burst: 0, rainbow: 0, secret: 0, games: 0,
  };
}
const statusOf = (h: number, i: number) => {
  const c = centsOf(h, i);
  return Math.abs(c) <= TUNED ? "ぴったり！" : c > 0 ? "たかい！ 水を いれよう" : "ひくい！ のんで へらそう";
};
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "コップから はなれたので、とめました。", show: "白紙の 演出が はじまったので、とめました。", tab: "" };

type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Game = ReturnType<typeof createGame>;
/** 水を 入れて いる／のんで いる（flow：おしつづけて 流れて いる・edge：あふれた／からっぽを 知らせた・next：つぎの 音の 時刻） */
type Hold = { i: number; dir: 1 | -1; t0: number; flow: boolean; edge: boolean; next: number };
/** 曲（st：曲の 時計 秒・wait：たたくのを まって いる 時刻・sched：音を よやくした 数・end：おわりの 秒・rm：動きを 減らす） */
type Run = { kind: Kind; song: number; tones: readonly Tone[]; spb: number; fall: number; idx: number; st: number; wait: number; good: number; sched: number; beat: number; end: number; miss: number; hint: boolean; rm: boolean };

function createGame(hooks: Hooks, box: HTMLElement) {
  const ui = hooks.ui;
  const lv = [...getRec().levels];
  const ok = lv.map((h, i) => isTuned(h, i));
  let tab = tabOf(lv);
  let phase: Phase = "idle";
  let sel = firstOff(lv);
  let song = 0;
  let gone = false;
  let bus: Bus | null = null;
  let water: ReturnType<typeof pour> | null = null;
  const hitN = [...Z8];
  const sparkN = [...Z8];
  const splashN = [...Z8];
  let beat = 0;
  let gulpN = 0;
  let bellN = 0;
  let judgeN = 0;
  let harmN = 0;
  let burst = 0;
  let rainbow = 0;
  let secretN = 0;
  let games = 0;
  /** ぜんぶ ぴったりを もう よろこんだか（1 つ ずれたら また） */
  let cheered = ok.every(Boolean);
  const recent: number[][] = Z8.map(() => []);
  let last = { i: -1, t: -1e9 };
  const sweep = { up: 0, down: 0, i: -1, t: -1e9 };
  let hold: Hold | null = null;
  let auto: { i: number; from: number; t0: number } | null = null;
  let run: Run | null = null;
  let raf = 0;
  let lastT = 0;
  let payT = 0;
  const owe = { track: 0, coins: 0, unlock: false };
  const timers = new Set<number>();
  const later = (ms: number, f: () => void) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      if (!gone) f();
    }, ms);
    timers.add(t);
  };
  const clearTimers = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers.clear();
  };

  /* 音（音を 出す 人だけ。止めると 通り道ごと とじて、つぎに 鳴らす ときに 作り直す） */
  function out(): AudioNode | null {
    if (gone || !getSaved().sound) return null;
    bus ??= makeBus();
    return bus?.node ?? null;
  }
  function hush() {
    water?.stop();
    water = null;
    bus?.stop();
    bus = null;
  }
  function save() {
    const r = getRec();
    const next = lv.map(round3);
    if (next.some((x, i) => x !== r.levels[i])) saveRec({ ...r, levels: next });
  }
  const busy = () => phase === "auto" || phase === "count" || phase === "song";
  /** しろの ドレミの とちゅうなら やめる（おとあわせの じゃまを しない） */
  function calm(p: Partial<Ui>) {
    if (run?.kind !== "scale") return;
    stopAll();
    p.phase = phase;
  }

  /* ───── たたく ───── */

  /** コップが 鳴る（音・ばち・波）。player：あなたが たたいた（しかけが 出る）・gliss：なぞって いる とちゅう */
  function strike(i: number, v: number, p: Partial<Ui>, sound = true, player = false, gliss = false) {
    const now = clock();
    if (sound) {
      const o = out();
      if (o) ring(o, hzOf(lv[i]), o.context.currentTime, v, panOf(i));
    }
    hitN[i]++;
    p.hit = [...hitN];
    p.act ??= "beat";
    p.beat = ++beat;
    if (!player) return p;
    // 同じ コップを はやく 何回も → しずくが はねる（曲の あいだは しない）
    const rc = recent[i].filter((t) => now - t < 1100);
    rc.push(now);
    recent[i] = rc;
    if (rc.length >= 4 && !run) {
      recent[i] = [];
      splashN[i]++;
      p.splash = [...splashN];
      p.say = "ぴちゃっ！ しずくが はねた";
    }
    // 2 つ いっしょ → きれいに ひびく 2 つなら「ハモった！」（どちらかが ずれて いると「にごってる？」）
    if (!gliss && last.i >= 0 && last.i !== i && now - last.t < 90 && SWEET.includes(Math.abs(TARGET[i] - TARGET[last.i]))) {
      p.harm = [++harmN, Math.min(i, last.i), Math.max(i, last.i), ok[i] && ok[last.i]];
    }
    if (!gliss) last = { i, t: now };
    // はしから はしまで つづけて → にじ
    const fast = now - sweep.t < 450;
    sweep.up = fast && i === sweep.i + 1 ? sweep.up + 1 : i === 0 ? 1 : 0;
    sweep.down = fast && i === sweep.i - 1 ? sweep.down + 1 : i === 7 ? 1 : 0;
    sweep.i = i;
    sweep.t = now;
    if (sweep.up >= 8 || sweep.down >= 8) {
      sweep.up = 0;
      sweep.down = 0;
      p.rainbow = ++rainbow;
      p.say = "キラキラ〜！ にじが でた！";
    }
    return p;
  }

  /** あなたが たたいた（ゆび・マウス・キー） */
  function hit(i: number, v = 0.9, gliss = false) {
    if (gone) return;
    const p: Partial<Ui> = {};
    if (tab === "tune") calm(p);
    strike(i, v, p, true, true, gliss);
    if (!run && p.say === undefined) p.say = "";
    if (tab === "tune" && phase === "idle") {
      sel = i;
      p.sel = sel;
      p.touched = true;
      if (!hold) hooks.say(`${SAY[i]}（${COLOR[i]}）：${statusOf(lv[i], i)}`);
    }
    const r = run;
    const tn = r?.tones[r.idx];
    if (r && tn && r.kind === "guide" && (phase === "count" || phase === "song")) {
      if (tn.deg !== i) {
        r.miss++;
        p.judge = [++judgeN, i, "miss"];
        if (r.miss >= 2) p.say = `ひかってる ${SAY[tn.deg]}の コップを たたいてね`;
      } else {
        const tt = tn.beat * r.spb;
        // ＋は おそい・−は はやい（まって いた ときは まった 時間）
        const off = r.wait >= 0 ? (clock() - r.wait) / 1000 : r.st - tt;
        if (r.st < tt) r.st = tt;
        r.wait = -1;
        r.miss = 0;
        r.hint = false;
        r.idx++;
        const k: Judge | "" = Math.abs(off) <= 0.12 ? "good" : Math.abs(off) <= 0.35 ? "ok" : "";
        if (k === "good") r.good++;
        if (k) p.judge = [++judgeN, i, k];
        p.idx = r.idx;
        p.good = r.good;
        p.wait = false;
        p.say = k === "good" && r.good % 6 === 0 ? "いいね！ その ちょうし" : "";
        if (phase === "count") {
          phase = "song";
          p.phase = phase;
        }
        kick();
      }
    }
    ui(p);
  }

  /* ───── 水を 入れる・のむ ───── */

  /** 水を d だけ かえる（ぴったりに なった・あふれた・からっぽも ここで） */
  function move(i: number, d: number, p: Partial<Ui>) {
    const nv = clamp(lv[i] + d, 0, MAX_LV);
    lv[i] = nv;
    p.lv = [...lv];
    if (hold && !hold.edge && d > 0 && nv >= MAX_LV) {
      hold.edge = true;
      splashN[i]++;
      p.splash = [...splashN];
      p.say = "あふれちゃう！";
    }
    if (hold && !hold.edge && d < 0 && nv <= 0) {
      hold.edge = true;
      p.say = "ぷはー！ からっぽ";
      p.act = "yay";
    }
    const t = isTuned(nv, i);
    if (t === ok[i]) return;
    ok[i] = t;
    if (!t) {
      cheered = false;
      return;
    }
    sparkN[i]++;
    p.spark = [...sparkN];
    if (auto) return;
    p.say = "ぴったり！ ここで 手を はなして";
    if (getSaved().sound) playNote({ n: 24, kind: "box", v: 0.16 });
    // ぴったりの 近くでは ゆっくりに もどす（手を はなしやすい）
    if (hold) hold.t0 = clock();
    hooks.say(`${SAY[i]}、ぴったり！ のこり ${nb(ok.filter((x) => !x).length, "こ")}。`);
  }
  /** おしはじめ（ちょんと おすと 少し。0.25 秒 おしつづけると 流れる。flowNow：コップを ながく おした） */
  function press(dir: 1 | -1, i = sel, flowNow = false) {
    if (gone || tab !== "tune") return;
    const p: Partial<Ui> = {};
    calm(p);
    if (phase !== "idle") return;
    if (hold) release(false);
    sel = i;
    hold = { i, dir, t0: clock(), flow: flowNow, edge: false, next: 0 };
    p.sel = sel;
    p.touched = true;
    p.say = "";
    p.pour = dir > 0 ? i : -1;
    p.drink = dir < 0 ? i : -1;
    p.act = dir > 0 ? "pour" : "drink";
    if (!flowNow) move(i, dir * STEP, p);
    ui(p);
    kick();
  }
  function stepHold(now: number, dt: number, p: Partial<Ui>) {
    const h = hold;
    if (!h) return;
    if (!h.flow) {
      if (now - h.t0 < 250) return;
      h.flow = true;
      h.t0 = now;
    }
    const a = (now - h.t0) / 1000;
    move(h.i, h.dir * (a < 0.6 ? 0.05 : a < 1.4 ? 0.1 : 0.18) * (ok[h.i] ? 0.4 : 1) * dt, p);
    const o = out();
    if (h.dir > 0) {
      if (o && !water) water = pour(o, lv[h.i]);
      water?.set(lv[h.i]);
      if (o && now >= h.next) {
        blip(o, lv[h.i]);
        h.next = now + 50 + rand() * 80;
      }
    } else if (now >= h.next) {
      h.next = now + 380;
      if (o) gulp(o);
      p.gulp = ++gulpN;
    }
  }
  function release(speak = true) {
    const h = hold;
    if (!h) return;
    hold = null;
    water?.stop();
    water = null;
    save();
    if (gone) return;
    ui({ pour: -1, drink: -1, act: "rest", lv: [...lv] });
    if (!speak) return;
    hooks.say(`${SAY[h.i]}：${statusOf(lv[h.i], h.i)}`);
    if (ok.every(Boolean) && !cheered) later(350, cheer);
    else if (ok[h.i]) {
      // ぴったりに なったら、つぎの ずれた コップへ
      const k = firstOff(lv, h.i + 1);
      later(900, () => {
        if (!hold && phase === "idle" && tab === "tune" && sel === h.i && !ok[k]) {
          sel = k;
          ui({ sel, say: `つぎは ${SAY[k]}（${COLOR[k]}）！` });
        }
      });
    }
  }
  /** ぜんぶ ぴったり：にじ・しろが よろこんで、ドレミファソラシド */
  function cheer() {
    if (gone || phase !== "idle" || cheered) return;
    cheered = true;
    ui({ rainbow: ++rainbow, act: "yay", say: "ぜんぶ ぴったり！ ②えんそうへ いこう" });
    hooks.say("8\u00a0この コップが ぜんぶ ぴったりに なりました。②えんそう で 曲を ひけます。");
    later(700, () => {
      if (phase === "idle" && !hold) begin("scale", 0);
    });
  }

  /* ───── まとめて あわせる（1 こずつ 水が うごいて、ぴったりで 鳴る） ───── */

  function tuneAll() {
    if (gone) return;
    stopAll();
    tab = "tune";
    if (ok.every(Boolean)) {
      ui({ tab, phase, touched: true, say: "もう ぜんぶ ぴったり だよ" });
      begin("scale", 0);
      return;
    }
    phase = "auto";
    auto = { i: -1, from: 0, t0: 0 };
    const p: Partial<Ui> = { tab, phase, touched: true, say: "まとめて あわせるよ…" };
    nextAuto(clock(), p);
    ui(p);
    hooks.say("まとめて あわせます。");
    kick();
  }
  function nextAuto(now: number, p: Partial<Ui>) {
    const a = auto;
    if (!a) return;
    let k = a.i + 1;
    while (k < 8 && ok[k]) k++;
    if (k >= 8) {
      auto = null;
      phase = "idle";
      save();
      p.phase = phase;
      p.pour = -1;
      p.drink = -1;
      p.act = "rest";
      later(250, cheer);
      return;
    }
    const up = AIM[k] > lv[k];
    a.i = k;
    a.from = lv[k];
    a.t0 = now + 120;
    sel = k;
    p.sel = sel;
    p.pour = up ? k : -1;
    p.drink = up ? -1 : k;
    p.act = up ? "pour" : "drink";
  }
  function stepAuto(now: number, p: Partial<Ui>) {
    const a = auto;
    if (!a || a.i < 0) return;
    const u = clamp((now - a.t0) / 360, 0, 1);
    lv[a.i] = a.from + (AIM[a.i] - a.from) * u * u * (3 - 2 * u);
    p.lv = [...lv];
    if (u < 1) return;
    lv[a.i] = round3(AIM[a.i]);
    move(a.i, 0, p);
    strike(a.i, 0.8, p);
    nextAuto(now, p);
  }

  /* ───── 曲（えんそう・おてほん・しろの ドレミ） ───── */

  function begin(kind: Kind, n: number) {
    if (gone) return;
    stopAll();
    const tones = kind === "scale" ? SCALE : TONES[n];
    const spb = 60 / (kind === "scale" ? 150 : SONGS[n].bpm);
    const end = tones[tones.length - 1];
    run = {
      kind, song: n, tones, spb, fall: clamp(2 * spb, 1, 1.5), idx: 0, st: kind === "scale" ? -0.12 : -2 * spb - 0.3, wait: -1, good: 0, sched: 0, beat: -99,
      end: (end.beat + Math.min(end.beats, 2)) * spb, miss: 0, hint: false, rm: reduced(),
    };
    phase = "count";
    if (kind !== "scale") {
      song = n;
      tab = "play";
    }
    const title = SONGS[n].title;
    const p: Partial<Ui> = { tab, phase, kind, song, idx: 0, good: 0, wait: false, act: "rest", pour: -1, drink: -1 };
    p.say = kind === "scale" ? "ドレミファソラシド♪" : kind === "demo" ? "しろが ひいて みせるね" : `『${title}』`;
    if (kind === "guide") p.games = ++games;
    ui(p);
    if (kind === "demo") hooks.say(`おてほん：『${title}』を しろが ひきます。`);
    if (kind === "guide") hooks.say(`えんそう：『${title}』。光る コップを、しずくが おちてきたら たたいてね。ぜんぶで ${nb(tones.length, "音")}。`);
    kick();
  }
  function stepRun(now: number, dt: number, p: Partial<Ui>) {
    const r = run;
    if (!r) return;
    if (r.wait < 0) r.st += dt;
    // 1 拍ごとに しろが ばちを ふる・はじめの 2 拍は「さん、はい！」
    if (r.kind !== "scale") {
      const b = Math.floor(r.st / r.spb + 1e-6);
      if (b !== r.beat) {
        r.beat = b;
        p.act = "beat";
        p.beat = ++beat;
        if (b === -2 || b === -1) {
          const o = out();
          if (o) tick(o, o.context.currentTime, b === -1);
          p.say = b === -2 ? "さん、" : "はい！";
        }
      }
    }
    if (phase === "count" && r.st >= 0) {
      phase = "song";
      p.phase = phase;
      if (r.kind !== "scale") p.say = "";
    }
    if (r.kind !== "guide") {
      // おてほん：音は 少し 先まで よやく・ばちと 波は その とき
      const o = out();
      while (r.sched < r.tones.length && r.tones[r.sched].beat * r.spb < r.st + 0.1) {
        const tn = r.tones[r.sched++];
        if (o) ring(o, hzOf(lv[tn.deg]), o.context.currentTime + Math.max(0, tn.beat * r.spb - r.st), 0.8, panOf(tn.deg));
      }
      while (r.idx < r.tones.length && r.tones[r.idx].beat * r.spb <= r.st) {
        const tn = r.tones[r.idx++];
        strike(tn.deg, 0, p, false);
        if (r.kind === "bot") {
          r.good++;
          p.judge = [++judgeN, tn.deg, "good"];
        }
        p.idx = r.idx;
        p.good = r.good;
      }
    } else if (r.idx < r.tones.length && r.wait < 0 && r.st >= r.tones[r.idx].beat * r.spb) {
      // あなたが たたくまで まつ
      r.st = r.tones[r.idx].beat * r.spb;
      r.wait = now;
      p.wait = true;
    } else if (r.wait >= 0 && !r.hint && now - r.wait > 2600) {
      r.hint = true;
      const d = r.tones[r.idx].deg;
      p.say = `ひかってる ${SAY[d]}（${COLOR[d]}）を たたいてね`;
    }
    if (r.idx >= r.tones.length && r.st >= r.end) {
      finish(p);
      return;
    }
    // しずく（その コップに とどく ときが たたく とき。動きを 減らす 設定では 3 だんで おりる）
    if (r.kind !== "scale")
      box.querySelectorAll<HTMLElement>(".hs-kb-drop").forEach((el) => {
        const tn = r.tones[Number(el.dataset.j)];
        if (!tn) return;
        let u = 1 - (tn.beat * r.spb - r.st) / r.fall;
        if (r.rm) u = Math.ceil(u * 3) / 3;
        el.style.setProperty("--p", clamp(u, 0, 1).toFixed(3));
        el.style.opacity = u > 0 ? "1" : "0";
      });
  }
  /** おしまい：記録は すぐ・ごほうびは 字が 出て 0.8 秒後（pay） */
  function finish(p: Partial<Ui>) {
    const r = run;
    if (!r) return;
    run = null;
    p.wait = false;
    if (r.kind === "scale" || r.kind === "demo") {
      phase = "idle";
      const n = ok.filter(Boolean).length;
      p.phase = phase;
      p.act = "yay";
      p.say = r.kind === "demo" ? "おしまい。こんどは あなたの ばん！" : n < 8 ? `ぴったりは ${nb(n, "こ")}。あと ${nb(8 - n, "こ")}！` : tab === "tune" ? "ばっちり！ ②えんそうで 曲を ひこう" : "ばっちり！ きれいな ドレミ♪";
      if (r.kind === "demo") hooks.say("おてほんが おわりました。［えんそうする］で ひいて みよう。");
      return;
    }
    phase = "end";
    const s = SONGS[r.song];
    const rec = getRec();
    const first = !rec.songs.includes(s.id);
    const coin = !rec.paid.includes(s.id);
    const songs = first ? SONG_IDS.filter((id) => id === s.id || rec.songs.includes(id)) : rec.songs;
    saveRec({ v: 1, levels: lv.map(round3), songs, paid: coin ? SONG_IDS.filter((id) => id === s.id || rec.paid.includes(id)) : rec.paid });
    owe.track++;
    if (coin) owe.coins++;
    if (SONG_IDS.every((id) => songs.includes(id))) owe.unlock = true;
    const off = ok.filter((x) => !x).length;
    p.phase = phase;
    p.act = "bow";
    p.burst = ++burst;
    p.idx = r.tones.length;
    p.say = off ? "ブラボー！ でも ちょっと 音が ずれてた かも？" : r.good ? `ブラボー！ ◎が ${nb(r.good, "こ")}` : "ブラボー！ さいごまで ひけたね";
    hooks.say(`『${s.title}』を さいごまで ひきました。${first ? "はじめての 曲です。" : ""}${off ? "おとあわせ を すると、もっと きれいに なります。" : ""}`);
    // さいごに ドミソド（いまの 水の 音で）
    const o = out();
    [0, 2, 4, 7].forEach((k, j) => {
      if (o) ring(o, hzOf(lv[k]), o.context.currentTime + 0.35 + j * 0.13, 0.7, panOf(k));
      later(350 + j * 130, () => ui(strike(k, 0, { act: "bow" }, false)));
    });
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, 800);
    later(3400, () => {
      if (phase !== "end") return;
      phase = "idle";
      ui({ phase, act: "rest", say: "" });
    });
  }
  function pay() {
    window.clearTimeout(payT);
    const o = { ...owe };
    owe.track = 0;
    owe.coins = 0;
    owe.unlock = false;
    for (let k = 0; k < o.track; k++) track("koppu");
    if (o.coins) addCoins(o.coins);
    if (o.unlock) unlock("koppu");
  }

  /* ───── 動かす・止める ───── */

  function kick() {
    if (raf || gone) return;
    lastT = clock();
    raf = requestAnimationFrame(frame);
  }
  function frame() {
    raf = 0;
    if (gone) return;
    const now = clock();
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    const p: Partial<Ui> = {};
    if (hold) stepHold(now, dt, p);
    if (auto) stepAuto(now, p);
    if (run) stepRun(now, dt, p);
    if (Object.keys(p).length) ui(p);
    // えんそうで まって いて、ヒントも 出した あとは うごく ものが ない：たたかれるまで 時計を 止める
    if (hold || auto || (run && !(run.wait >= 0 && run.hint))) raf = requestAnimationFrame(frame);
  }
  function stopAll() {
    release(false);
    auto = null;
    run = null;
    clearTimers();
    phase = "idle";
  }
  /** 止める（曲・まとめて の とちゅうだった ときだけ 字を 出す） */
  function stop(why: Why) {
    const was = busy();
    const any = was || !!hold || phase === "end";
    stopAll();
    save();
    if (why === "hidden" || why === "away" || why === "show") hush();
    if (!any || gone) return false;
    ui({ phase, act: "rest", wait: false, pour: -1, drink: -1, say: was && why === "stop" ? "とめたよ" : "" });
    if (was && HOLD[why]) hooks.say(`${HOLD[why]}${why === "stop" ? "" : "また はじめから できます。"}`);
    return was;
  }
  const onVis = () => {
    if (document.hidden) stop("hidden");
  };
  const onHide = () => {
    pay();
    release(false);
    save();
  };
  const onBlur = () => release();
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", onHide);
  window.addEventListener("blur", onBlur);

  return {
    hit,
    press,
    release,
    /** ちょんと 1 回（キーボードの Enter など） */
    nudge(dir: 1 | -1) {
      press(dir);
      release();
    },
    canPour: () => tab === "tune" && (phase === "idle" || run?.kind === "scale"),
    busy,
    stop,
    tab(t: Tab) {
      if (t === tab) return;
      stop("tab");
      tab = t;
      if (t === "tune" && ok[sel]) sel = firstOff(lv, sel);
      ui({ tab, sel, say: "" });
      hooks.say(t === "tune" ? "①おとあわせ。コップを たたいて、メーターを 見ながら 水を いれたり のんだり します。" : "②えんそう。曲を えらんで［えんそうする］を おしてね。");
    },
    /** おとあわせ：となりの コップを えらぶ */
    step(d: number) {
      const p: Partial<Ui> = {};
      calm(p);
      if (tab !== "tune" || phase !== "idle") return;
      sel = (sel + d + 8) % 8;
      p.sel = sel;
      p.touched = true;
      p.say = "";
      ui(p);
      hooks.say(`${SAY[sel]}（${COLOR[sel]}）：${statusOf(lv[sel], sel)}`);
    },
    bell() {
      const p: Partial<Ui> = {};
      calm(p);
      if (gone || tab !== "tune" || phase !== "idle") return;
      const i = sel;
      p.touched = true;
      if (!getSaved().sound) {
        p.say = "音を 出すと、めあての 音が きこえるよ";
        ui(p);
        return;
      }
      playNote({ n: TARGET[i], kind: "bell", v: 0.5 });
      p.bell = ++bellN;
      p.say = `これが ${SAY[i]}の 音。コップと くらべてね`;
      ui(p);
      later(850, () => ui(strike(i, 0.85, {})));
    },
    tuneAll,
    guide: () => begin("guide", song),
    demo: () => begin("demo", song),
    pick(d: number) {
      if (run) return;
      song = (song + d + SONGS.length) % SONGS.length;
      if (phase === "end") phase = "idle";
      ui({ song, phase, say: "" });
      hooks.say(`${nb(song + 1, "きょく")}め：${SONGS[song].title}`);
    },
    /** しろを おした：ドレミファソラシド */
    shiro() {
      if (run || auto) {
        ui({ act: "huh", say: "いま ひいてるよ" });
        return;
      }
      release(false);
      begin("scale", 0);
    },
    secret() {
      if (gone) return;
      const k = secretN % 3;
      const o = out();
      if (o) funny(o, k);
      secretN++;
      ui({ secret: secretN, act: "huh", say: FUN[k] });
    },
    /** コップの 水を いれかえる（さいしょから おとあわせ） */
    reset() {
      stopAll();
      messy().forEach((h, i) => {
        lv[i] = h;
        ok[i] = isTuned(h, i);
      });
      cheered = false;
      tab = "tune";
      sel = firstOff(lv);
      save();
      ui({ tab, phase, sel, lv: [...lv], touched: true, act: "yay", say: "水を いれかえたよ。もう いちど おとあわせ！" });
      hooks.say("コップの 水を いれかえました。①おとあわせ から です。");
    },
    /** 音を 出さない ように なった */
    mute: hush,
    visible(v: boolean) {
      if (!v && (busy() || hold)) stop("away");
    },
    destroy() {
      pay();
      stopAll();
      save();
      hush();
      gone = true;
      cancelAnimationFrame(raf);
      raf = 0;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("blur", onBlur);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({
            tab, phase, sel, song: SONG_IDS[song], lv: lv.map(round3), ok: [...ok], cents: lv.map((h, i) => Math.round(centsOf(h, i))),
            run: run && { kind: run.kind, idx: run.idx, n: run.tones.length, st: +run.st.toFixed(2), wait: run.wait >= 0, good: run.good },
            hold: !!hold, auto: !!auto, raf: !!raf, timers: timers.size, bus: !!bus, owe: { ...owe }, rec: getRec(),
          }),
          levels: () => lv.map(round3),
          /** i の 水を h に（0〜1）。めあてからの セントを かえす */
          set(i: number, h: number) {
            lv[i] = clamp(h, 0, MAX_LV);
            ok[i] = isTuned(lv[i], i);
            save();
            ui({ lv: [...lv] });
            return Math.round(centsOf(lv[i], i));
          },
          /** すぐに ぜんぶ ぴったり */
          tuneAll() {
            stopAll();
            AIM.forEach((a, i) => {
              lv[i] = round3(a);
              ok[i] = true;
            });
            cheered = true;
            save();
            ui({ phase, lv: [...lv] });
            return lv.map((h, i) => Math.round(centsOf(h, i)));
          },
          /** ［まとめて あわせる］と 同じ（水が うごく） */
          autoTune: tuneAll,
          /** 曲を 自動で ひく（ひいた ことに なる＝ごほうびも 出る） */
          play(id: string) {
            const i = SONG_IDS.indexOf(id);
            if (i >= 0) begin("bot", i);
            return i >= 0;
          },
          /** えんそうを はじめる（たたくのは tap で） */
          guide(id: string) {
            const i = SONG_IDS.indexOf(id);
            if (i >= 0) begin("guide", i);
            return i >= 0;
          },
          listen(id: string) {
            const i = SONG_IDS.indexOf(id);
            if (i >= 0) begin("demo", i);
            return i >= 0;
          },
          /** いま まって いる コップ（えんそう。ない ときは -1） */
          want: () => (run ? (run.tones[run.idx]?.deg ?? -1) : -1),
          tap: (i: number) => hit(i),
          /** いまの 曲を さいごまで ひいた ことに する */
          finish() {
            if (run) {
              run.idx = run.tones.length;
              run.sched = run.tones.length;
              run.st = run.end;
              run.wait = -1;
              kick();
            }
            return phase;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** コップの 列に ふれて いる 指・マウス（on：はじめの 音を 鳴らした・moved：なぞって いる・pour：水を 入れて いる） */
type Ptr = { i: number; x: number; y: number; on: boolean; moved: boolean; pour: boolean; t: number };

export function SecretKoppu() {
  const rec = useRec();
  const { sound } = useSaved();
  const [ui, setUi] = useState<Ui>(initUi);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const bigRef = useRef<HTMLButtonElement>(null);
  const stopRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  const ptrs = useRef(new Map<number, Ptr>());
  /** さいごに 指・マウスを おした／はなした 時（その すぐ あとの click は 2 回目に しない。キーや 読み上げの click だけ 鳴らす） */
  const lastPtr = useRef(-1e9);
  const songWas = useRef(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const g = createGame(
      {
        ui: (p) => setUi((u) => ({ ...u, ...p })),
        say: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)),
      },
      box,
    );
    gameRef.current = g;
    const off = on((e) => {
      if (e.type === "play") g.stop("show");
    });
    // コップから 遠く（上下 300px より 外へ）はなれて 0.4 秒 たったら 止める（画面の 大きさが 一瞬 かわった だけでは 止めない）
    let awayT = 0;
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              window.clearTimeout(awayT);
              if (!es[es.length - 1].isIntersecting) awayT = window.setTimeout(() => g.visible(false), 400);
            },
            { rootMargin: "300px 0px" },
          );
    io?.observe(box);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuKoppu = g.dev;
    const ps = ptrs.current;
    return () => {
      off();
      io?.disconnect();
      window.clearTimeout(awayT);
      ps.forEach((p) => window.clearTimeout(p.t));
      ps.clear();
      if (DEV) delete wnd.__muchuKoppu;
      g.destroy();
      gameRef.current = null;
    };
  }, []);
  // 音を 出さない ように した：鳴って いる 音を 止める
  useEffect(() => {
    if (!sound) gameRef.current?.mute();
  }, [sound]);
  // えんそうを はじめた：箱の 下が 画面の 下に かくれて いたら、見える 所まで
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: reduced() ? "auto" : "smooth" });
  }, [ui.games]);

  const { tab, phase, lv } = ui;
  const songOn = (phase === "count" || phase === "song") && ui.kind !== "scale";
  // はじめた／おわった：おした ボタンが 消えるので、フォーカスは［とめる］／［えんそうする］へ
  useEffect(() => {
    if (songWas.current === songOn) return;
    songWas.current = songOn;
    const a = document.activeElement;
    if (a && a !== document.body && !footRef.current?.contains(a)) return;
    (songOn ? stopRef : bigRef).current?.focus({ preventScroll: true });
  }, [songOn]);

  const g = () => gameRef.current;
  const fromPtr = (e: ReactMouseEvent) => e.detail !== 0 && e.timeStamp - lastPtr.current < 600;
  const colAt = (el: HTMLElement, x: number) => {
    const r = el.getBoundingClientRect();
    const i = Math.floor(((x - r.left) / r.width) * 8);
    return i >= 0 && i < 8 ? i : -1;
  };
  // コップの 列：マウスは おした とき、指は 0.09 秒 まってから 鳴る（ページを 動かす 指では 鳴らない）。
  // そこから うごかさずに 0.3 秒 → その コップに 水が はいる（おとあわせ）。よこに なぞると つぎつぎ 鳴る
  const first = (id: number) => {
    const p = ptrs.current.get(id);
    const game = g();
    if (!p || !game || p.on) return;
    window.clearTimeout(p.t);
    p.on = true;
    game.hit(p.i);
    if (p.moved || !game.canPour()) return;
    p.t = window.setTimeout(() => {
      if (p.moved || ptrs.current.get(id) !== p) return;
      p.pour = true;
      g()?.press(1, p.i, true);
    }, 300);
  };
  const rowDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    lastPtr.current = e.timeStamp;
    const i = colAt(e.currentTarget, e.clientX);
    if (i < 0 || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    const id = e.pointerId;
    const p: Ptr = { i, x: e.clientX, y: e.clientY, on: false, moved: false, pour: false, t: 0 };
    ptrs.current.set(id, p);
    if (e.pointerType === "touch") p.t = window.setTimeout(() => first(id), 90);
    else {
      e.currentTarget.setPointerCapture?.(id);
      first(id);
    }
  };
  const rowMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const id = e.pointerId;
    const p = ptrs.current.get(id);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved) {
      if (Math.hypot(dx, dy) <= 8) return;
      p.moved = true;
      window.clearTimeout(p.t);
      if (p.pour) {
        p.pour = false;
        g()?.release();
      }
      if (!p.on) {
        // たてに うごいた 指は ページを 動かす 指（鳴らさない）
        if (Math.abs(dy) > Math.abs(dx)) {
          ptrs.current.delete(id);
          return;
        }
        first(id);
      }
    }
    const i = colAt(e.currentTarget, e.clientX);
    if (i >= 0 && i !== p.i) {
      p.i = i;
      g()?.hit(i, 0.7, true);
    }
  };
  const rowUp = (e: ReactPointerEvent<HTMLDivElement>, cancel = false) => {
    lastPtr.current = e.timeStamp;
    const p = ptrs.current.get(e.pointerId);
    if (!p) return;
    ptrs.current.delete(e.pointerId);
    window.clearTimeout(p.t);
    if (!p.on && !cancel) {
      primeAudio();
      g()?.hit(p.i);
    }
    if (p.pour) g()?.release();
  };
  // ［水を いれる］［しろが のむ］：おして いる あいだ（キーボードの Enter は 1 回 ちょんと）
  const holdDown = (e: ReactPointerEvent<HTMLButtonElement>, dir: 1 | -1) => {
    lastPtr.current = e.timeStamp;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    primeAudio();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    g()?.press(dir);
  };
  const holdUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    lastPtr.current = e.timeStamp;
    g()?.release();
  };
  const holdClick = (e: ReactMouseEvent, dir: 1 | -1) => {
    if (fromPtr(e)) return;
    primeAudio();
    g()?.nudge(dir);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const game = g();
    if (!game || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const i = /^[1-8]$/.test(k) ? Number(k) - 1 : k.length === 1 ? KEYS.indexOf(k) : -1;
    if (i >= 0 || k === "9" || k === "l") {
      e.preventDefault();
      if (e.repeat) return;
      primeAudio();
      if (i >= 0) game.hit(i);
      else game.secret();
    } else if (k === "Escape" && game.busy()) {
      e.preventDefault();
      game.stop("stop");
    } else if (game.canPour() && (k === "ArrowLeft" || k === "ArrowRight")) {
      e.preventDefault();
      game.step(k === "ArrowLeft" ? -1 : 1);
    } else if (game.canPour() && (k === "ArrowUp" || k === "ArrowDown" || k === "+" || k === "-")) {
      e.preventDefault();
      if (e.repeat) return;
      primeAudio();
      game.press(k === "ArrowUp" || k === "+" ? 1 : -1);
    }
  };
  const onKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (["ArrowUp", "ArrowDown", "+", "-"].includes(e.key)) g()?.release();
  };
  const start = (kind: "guide" | "demo") => {
    primeAudio();
    if (kind === "guide") g()?.guide();
    else g()?.demo();
  };

  const tuned = lv.map((h, i) => isTuned(h, i));
  const nOk = tuned.filter(Boolean).length;
  const busy = phase === "auto" || songOn;
  const tones = TONES[ui.song];
  const next = songOn ? (tones[ui.idx]?.deg ?? -1) : -1;
  const drops = songOn ? tones.slice(ui.idx, ui.idx + 10).map((t, k) => [ui.idx + k, t.deg] as const) : [];
  const c = centsOf(lv[ui.sel], ui.sel);
  const hint = tuned[ui.sel] || phase !== "idle" ? "" : c > 0 ? "in" : "out";
  const s = SONGS[ui.song];
  const say =
    ui.say ||
    (!sound && !ui.touched
      ? "いまは 音が でないよ。下の スイッチで 音を 出してね"
      : tab === "tune"
        ? ui.pour >= 0
          ? "とくとく…"
          : ui.drink >= 0
            ? "ごくごく…"
            : !ui.touched
              ? "コップを たたいて みて！ ながく おすと 水が はいるよ"
              : nOk === 8
                ? "ぜんぶ ぴったり！ ②えんそうへ いこう"
                : `${SAY[ui.sel]}：${statusOf(lv[ui.sel], ui.sel)}`
        : songOn
          ? ui.wait
            ? "ひかってる コップを たたいてね"
            : `♪ ${ui.kind === "demo" ? "おてほん" : s.title}`
          : nOk < 8
            ? "ずれた コップが あるよ。①おとあわせ で なおせるよ"
            : "きょくを えらんで［えんそうする］を おしてね");

  return (
    <section className="hm-sec hs-kb" aria-labelledby="hs-kb-h">
      <div className="hm-wrap">
        <h2 id="hs-kb-h" className="hm-h2 px-title">
          しろの<wbr />コップ<wbr />けんばん
        </h2>
        <p className="hm-lead">
          <span className="keep">{"コップの 水で 音を そろえて、"}</span>
          <span className="keep">{"えんそうしよう。"}</span>
        </p>

        <div className="hs-kb-game">
          <div
            ref={boxRef} className="hs-kb-box" data-tab={tab} data-phase={phase} data-wait={ui.wait || undefined} data-all={nOk === 8 || undefined}
            onKeyDown={onKey} onKeyUp={onKeyUp} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && g()?.release()}
          >
            <div className="hs-kb-tabs" role="group" aria-label="すること">
              <button type="button" className="hs-kb-tab" aria-pressed={tab === "tune"} onClick={() => g()?.tab("tune")}>
                ① おとあわせ
                <small>{`ぴったり ${nOk}/8`}</small>
              </button>
              <button type="button" className="hs-kb-tab" aria-pressed={tab === "play"} onClick={() => g()?.tab("play")}>
                ② えんそう
                <small>{`ひけた きょく ${rec.songs.length}/${SONGS.length}`}</small>
              </button>
            </div>

            <div className="hs-kb-stage" data-act={ui.act} data-swing={ui.beat % 2 ? "a" : "b"}>
              <div
                className="hs-kb-row" role="group" aria-label={"8\u00a0この コップ（たたくと 鳴る）"}
                onPointerDown={rowDown} onPointerMove={rowMove} onPointerUp={(e) => rowUp(e)} onPointerCancel={(e) => rowUp(e, true)} onContextMenu={(e) => e.preventDefault()}
              >
                {HEX.map((col, i) => (
                  <button
                    key={i} type="button" className="hs-kb-cup" style={{ "--c": col, "--lv": lv[i] } as CSSProperties} data-n={NOTE[i]} data-hi={i === 7 || undefined}
                    data-ok={tuned[i] || undefined} data-sel={(tab === "tune" && ui.sel === i) || undefined} data-next={i === next || undefined}
                    aria-label={`${SAY[i]}（${COLOR[i]}）${tab === "tune" ? `：${tuned[i] ? "ぴったり" : centsOf(lv[i], i) > 0 ? "たかい" : "ひくい"}` : ""}${i === next ? "。つぎは ここ" : ""}`}
                    aria-keyshortcuts={`${i + 1} ${KEYS[i].toUpperCase()}`} onClick={(e) => !fromPtr(e) && (primeAudio(), g()?.hit(i))}
                  >
                    <span className="hs-kb-glass">
                      <span className="hs-kb-water">{ui.hit[i] > 0 && <i key={ui.hit[i]} className="hs-kb-rip" />}</span>
                    </span>
                    {drops.map(([j, d]) => (d === i ? <i key={j} className="hs-kb-drop" data-j={j} /> : null))}
                    {ui.pour === i && <i className="hs-kb-stream" />}
                    {ui.pour === i && <i className="hs-kb-jug" />}
                    {ui.drink === i && <i className="hs-kb-straw" />}
                    {ui.drink === i && ui.gulp > 0 && (
                      <i key={`g${ui.gulp}`} className="hs-kb-gk">
                        ごく
                      </i>
                    )}
                    {ui.hit[i] > 0 && <i key={`m${ui.hit[i]}`} className="hs-kb-mallet" />}
                    {ui.spark[i] > 0 && (
                      <i key={`s${ui.spark[i]}`} className="hs-kb-spark">
                        ✦
                      </i>
                    )}
                    {ui.splash[i] > 0 && <i key={`p${ui.splash[i]}`} className="hs-kb-splash" />}
                    {ui.judge[0] > 0 && ui.judge[1] === i && (
                      <i key={`j${ui.judge[0]}`} className="hs-kb-judge" data-k={ui.judge[2]}>
                        {JUDGE[ui.judge[2]]}
                      </i>
                    )}
                  </button>
                ))}
                {ui.harm[0] > 0 && (
                  <span key={`h${ui.harm[0]}`} className="hs-kb-harm" data-nice={ui.harm[3] || undefined} style={{ "--x": (ui.harm[1] + ui.harm[2] + 1) / 16 } as CSSProperties} aria-hidden="true">
                    {ui.harm[3] ? "ハモった！" : "にごってる？"}
                  </span>
                )}
                {ui.rainbow > 0 && <span key={`r${ui.rainbow}`} className="hs-kb-rainbow" aria-hidden="true" />}
              </div>

              <div className="hs-kb-front">
                <button type="button" className="hs-kb-me" aria-label="しろ（ドレミファソラシドを ひく）" onClick={() => (primeAudio(), g()?.shiro())}>
                  <DressedShiro size={50} />
                  <i className="hs-kb-bachi" aria-hidden="true" />
                </button>
                <p className="hs-kb-say">{say}</p>
                <button type="button" className="hs-kb-mini" data-n={ui.secret} aria-label="ひみつの ちいさな コップ" aria-keyshortcuts="9 L" onClick={() => (primeAudio(), g()?.secret())}>
                  <i key={ui.secret} aria-hidden="true" />
                </button>
              </div>
              {ui.burst > 0 && (
                <span key={`b${ui.burst}`} className="hs-kb-fubuki" aria-hidden="true">
                  {FUBUKI.map((st, k) => (
                    <i key={k} style={st} />
                  ))}
                </span>
              )}
            </div>

            <div ref={footRef} className="hs-kb-foot" data-busy={busy || undefined}>
              {!sound && (
                <button type="button" className="hs-kb-on" onClick={() => setSound(true)}>
                  音を出して あそぶ
                </button>
              )}
              {tab === "tune" ? (
                <>
                  <div className="hs-kb-meter" style={{ "--c": HEX[ui.sel], "--x": Math.sign(c) * Math.min(1, (Math.abs(c) / 300) ** 0.6) } as CSSProperties} data-st={tuned[ui.sel] ? "ok" : c > 0 ? "hi" : "lo"}>
                    <b className="hs-kb-chip" aria-hidden="true">
                      {NOTE[ui.sel]}
                    </b>
                    <span className="hs-kb-gauge" aria-hidden="true">
                      <i />
                    </span>
                    <span className="hs-kb-mt">{tuned[ui.sel] ? "ぴったり" : c > 0 ? "たかい" : "ひくい"}</span>
                    <button type="button" className="hs-kb-bell" data-n={ui.bell} aria-label={`めあての ${SAY[ui.sel]}の 音を きく`} onClick={() => (primeAudio(), g()?.bell())}>
                      <Sprite key={ui.bell} name="bell" size={26} />
                    </button>
                  </div>
                  <div className="hs-kb-acts" data-hint={hint || undefined}>
                    <button
                      type="button" className="hs-kb-hold" data-k="in" aria-keyshortcuts="ArrowUp"
                      onPointerDown={(e) => holdDown(e, 1)} onPointerUp={holdUp} onPointerCancel={holdUp} onLostPointerCapture={holdUp}
                      onClick={(e) => holdClick(e, 1)} onContextMenu={(e) => e.preventDefault()}
                    >
                      水を いれる
                    </button>
                    <button
                      type="button" className="hs-kb-hold" data-k="out" aria-keyshortcuts="ArrowDown"
                      onPointerDown={(e) => holdDown(e, -1)} onPointerUp={holdUp} onPointerCancel={holdUp} onLostPointerCapture={holdUp}
                      onClick={(e) => holdClick(e, -1)} onContextMenu={(e) => e.preventDefault()}
                    >
                      しろが のむ
                    </button>
                    <button type="button" className="hs-kb-auto" onClick={() => (primeAudio(), g()?.tuneAll())}>
                      まとめて あわせる
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="hs-kb-sign" inert={songOn}>
                    <button type="button" className="hs-kb-arrow" aria-label="まえの きょく" onClick={() => g()?.pick(-1)}>
                      ◀
                    </button>
                    <p className="hs-kb-title">
                      {s.title}
                      <small>{rec.songs.includes(s.id) ? "✓ ひけた" : `${ui.song + 1} / ${SONGS.length}`}</small>
                    </p>
                    <button type="button" className="hs-kb-arrow" aria-label="つぎの きょく" onClick={() => g()?.pick(1)}>
                      ▶
                    </button>
                  </div>
                  {songOn ? (
                    <div className="hs-kb-run">
                      <span className="hs-kb-prog" aria-hidden="true">
                        <i style={{ "--p": ui.idx / tones.length } as CSSProperties} />
                      </span>
                      <span className="hs-kb-count">{`${ui.idx} / ${tones.length}`}</span>
                      <button ref={stopRef} type="button" className="hs-kb-stop" onClick={() => g()?.stop("stop")}>
                        とめる
                      </button>
                    </div>
                  ) : (
                    <div className="hs-kb-acts2">
                      <button ref={bigRef} type="button" className="hs-kb-big" onClick={() => start("guide")}>
                        ▶ えんそうする
                      </button>
                      <button type="button" className="hs-kb-demo" onClick={() => start("demo")}>
                        おてほん
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="hs-kb-side">
            <p className="hs-kb-rec">
              <span className="keep">{`ひけた きょく ${rec.songs.length} / ${SONGS.length}`}</span>
              <span className="keep">{`ぴったりの コップ ${nOk} / 8`}</span>
            </p>
            <SoundSwitch />
            {sound && (
              <p className="hs-kb-note">
                <span className="keep">音が 聞こえない ときは、</span>
                <span className="keep">スマホの 消音（マナーモード）を 切ってね。</span>
              </p>
            )}
            <button type="button" className="hs-kb-reset" onClick={() => g()?.reset()}>
              コップの 水を いれかえる
            </button>
            <p className="hs-kb-kb">
              <span className="keep">キーボードでも あそべます</span>
              <span className="keep">（1〜8 か A S D F G H J K で たたく、</span>
              <span className="keep">おとあわせは ← → で えらんで ↑ ↓ で 水、</span>
              <span className="keep">Esc で とめる）</span>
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
