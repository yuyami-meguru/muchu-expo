"use client";

/*
 * v0.42.0（2026-12-02 ユーザー「12 周目も足す」）：夢中万博すごろく（ひみつのホーム）。
 * あの日の一日（大原駅前のバス停 → 無料送迎バス → 正門 → 坂道 → 知育館 → … → ゴールの夢中アワード）を、すごろくで もう一度。
 * 盤・できごと・小さなドット絵は secret-sugoroku-data.ts（あの日のことは、サイトに載っていることだけ）。
 * - 1〜4 人（1 台を回して遊ぶ）と、しろ（コンピューター）。1 人のときは、しろが かならず入る。
 *   8 色のバンダナから、押した順に 1 人 1 色（同じ色は選べない）。名前は色から（「赤バンダナ」）。字は打たない
 * - 盤は 30 マスの まがりくねった道（せまい画面は 5 列 × 6 段、中くらいは 6 列 × 5 段、広い画面は 10 列 × 3 段）。
 *   マスには小さなドット絵と番号と、できごとの札。長い文は、盤の下のカードに出す（カードは、つぎの人の番になっても、
 *   つぎに だれかが止まるまで そのまま。だれの番かは、上の札とボタン。しろの ひとことは、ボタンに）
 * - ［さいころを ふる］（スペース・Enter でも）。0.7 秒ころがって（動きを減らす設定では、すぐ）、こまが 1 マスずつ はねて進む（1 マスごとに音）
 * - できごと（30 マスのうち 13）：すすむ・もどる・1 回休み・もう 1 回・ワープ・みんな すすむ。続けては起きない（すすんだ先のできごとは、なし）
 * - ゴールに着くか、こえたら上がり（ぴったりでなくてよい）。のこりが 1 人になるまで続けて、順位を決める（のこりの人は、進んだ順）
 * - しろの番は、少し待って、ひとこと言ってから、ひとりでに ふる。ほかのタブ・アプリへ移ったら、すごろくの時計（しろ・こまの動き）を止める
 * - 人が 1 ばんで ゴールした その時に、ひみつ「すごろくの 1 番」（unlock("sugoroku")）。
 *   けっかが出たら（0.6 秒あとに）、きょうのおねがい（track("sugoroku")）
 * - 記録はその端末の localStorage（muchu-sugoroku。{ v: 1, plays, wins, best }）にだけ。読めない・書けないブラウザでも遊べる。
 *   とちゅうのすごろくは残さない（［やめる］は、たしかめてから。開き直すと、はじめの画面）
 * - 音（［音を出す］の人だけ）：ころがる音・こまの音（その人の色の音＝ドレミ…）・できごとのチャイム・ゴールのファンファーレ
 * - 確かめる用（手元の画面だけ）：window.__muchuSugoroku（force で出る目を決める・fast で時間を速く・auto で人の番もひとりでに）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { Pixels } from "@/components/pixel/sprites";
import { badgeOf, COLOR_NAMES, diceRows, DYES, fxLabel, GOAL, nb, PIECE, PIECE_WHITE, SHIRO_BIG, SQUARES, type Ev, type Sq } from "./secret-sugoroku-data";
import type { NoteKind } from "./opening/types";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-sugoroku.css";

/** 押したとき・時計の中だけで呼ぶ道具（描くときには呼ばない） */
const rnd = () => Math.random();
const now = () => performance.now();
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DEV = process.env.NODE_ENV !== "production";
const DICE = [1, 2, 3, 4, 5, 6].map(diceRows);

/* ───── 記録（localStorage の muchu-sugoroku） ───── */

const KEY = "muchu-sugoroku";
type Rec = {
  v: 1;
  /** さいごまで あそんだ回数 */
  plays: number;
  /** 人が 1 ばんだった回数 */
  wins: number;
  /** 人が 1 ばんのとき、ゴールまでに さいころを ふった回数の、いちばん少ない数（0 は記録なし） */
  best: number;
};
const EMPTY: Rec = { v: 1, plays: 0, wins: 0, best: 0 };
let rec: Rec = EMPTY;
let loaded = false;
const subs = new Set<() => void>();
const count = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 ? Math.min(x, 1e9) : 0);

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Rec> | null;
    if (!v || typeof v !== "object") return EMPTY;
    return { v: 1, plays: count(v.plays), wins: count(v.wins), best: count(v.best) };
  } catch {
    return EMPTY;
  }
}
function getRec() {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    rec = load();
  }
  return rec;
}
function saveRec(next: Rec) {
  rec = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは記録のまま */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      rec = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribe, getRec, () => EMPTY);

/* ───── 1 回のようす ───── */

/** c は色（0〜7。しろは -1）・rest は 1 回休み・rank は順位（0 は未定）・goal はゴールした・rolls は ふった回数 */
type Pl = { c: number; cpu: boolean; pos: number; rest: number; rank: number; goal: boolean; rolls: number };
type Tone = "turn" | "plain" | "goal" | "rest" | Ev["k"];
/** 盤の下のカード（n は出した順の番号。かわるたびに、ぽんと出す） */
type Card = { n: number; who: number; sq: number; title: string; text: string; fx: string; tone: Tone };
/** wait：さいころを待つ・roll：ころがる・move：こまが動く／できごとを見せる・end：けっか */
type Phase = "wait" | "roll" | "move" | "end";
type Game = {
  id: number;
  ps: Pl[];
  turn: number;
  phase: Phase;
  face: number;
  card: Card | null;
  live: string;
  ranks: number;
  /** 光らせるマスと、その回数（かわるたびに光りなおす） */
  flash: number;
  flashN: number;
  /** しろの ひとこと（しろの番に、さいころのボタンに出す） */
  say: string;
  /** けっかの札：はじめての 1 ばん・いちばん少ない回数を こうしん */
  news: "" | "first" | "best";
};

const nameOf = (p: Pl) => (p.cpu ? "しろ" : `${COLOR_NAMES[p.c]}バンダナ`);
const colorOf = (p: Pl) => (p.cpu ? "#ffffff" : DYES[p.c]);

/** 時間（ミリ秒）。できごとは、読める長さ（2 人＋しろで 2〜3 分くらいになるように） */
const T = { tick: 70, spin: 700, pause: 260, hop: 250, plain: 1300, event: 2100, after: 550, rest: 1800, cpu: 1400, goal: 2000, last: 1200 };
const CPU_SAY = ["えいっ！", "いくよー！", "なにが でるかな？", "どきどき…", "それっ！"];
const SCALE8 = [0, 2, 4, 5, 7, 9, 11, 12];

/* ───── 音（［音を出す］の人だけ） ───── */

const soundOn = () => getSaved().sound;
/** 音を鳴らす（［音を出す］の人だけ）。ns は高さ（ド＝0）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (soundOn()) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const sndStart = () => ring("chip", 0.32, [0, 4, 7, 12], 0.07);
const sndTick = () => ring("pop", 0.2, [14 + Math.floor(rnd() * 8)]);
const sndDie = (n: number) => ring("chip", 0.3, [12 + SCALE8[n]]);
/** こまの音：その人の色の音（赤＝ド … ピンク＝高いド。しろは高いミ）。1 マスおきに 5 度上。もどるときは 1 オクターブ下 */
const sndHop = (p: Pl, k: number, back: boolean) => ring("pop", 0.34, [(p.cpu ? 16 : SCALE8[p.c]) + (k % 2 ? 7 : 0) - (back ? 12 : 0)]);
/** できごとのチャイム（よいことは上がる鐘・もどる／休みは、やわらかい低い音・ワープは風も） */
function sndEvent(k: Tone) {
  if (k === "back" || k === "rest") return ring("pluck", 0.45, [-5, -9], 0.18);
  if (k === "warp") ring("swish", 0.4, [0]);
  ring("bell", 0.3, [12, 16, 19], 0.09, 0.06);
}
const sndWarp = () => ring("chip", 0.22, [19, 24], 0.08);
/** ゴール：8 色の音（ドレミファソラシド）のファンファーレ。けっかでは、高い和音をもう 1 回 */
function sndGoal(last: boolean) {
  ring("box", 0.3, SCALE8, 0.08, 0.04);
  ring("bell", 0.2, [0, 4, 7, 12], 0, 0.75);
  if (last) ring("bell", 0.16, [12, 16, 19, 24], 0, 1.2);
}

/* ───── すごろくの動き（画面を使わない。止められる時計で、1 歩ずつ進める） ───── */

type Want = "dice" | "res" | "go" | "no" | null;
type Hooks = { push: (g: Game | null) => void; party: () => void; want: (w: Want) => void };
type Engine = ReturnType<typeof createEngine>;

function createEngine(h: Hooks) {
  let g: Game | null = null;
  let seq = 0;
  let cardN = 0;
  /* 確かめる用（手元だけ）：出る目・時間の速さ・人の番もひとりでに */
  const forced: number[] = [];
  /** 番が来たときの、みんなの場所と 1 回休み（できごとの効き目を、あとから照らし合わせる） */
  const hist: { turn: number; pos: number[]; rest: number[] }[] = [];
  let scale = 1;
  let autoHuman = false;

  /* 止められる時計（タブを はなれたとき・［やめる］を たしかめているあいだは、止める） */
  type Task = { fn: () => void; due: number; left: number; h: number };
  const tasks = new Set<Task>();
  const holds = new Set<string>();
  const arm = (t: Task) => {
    t.due = now() + t.left;
    t.h = window.setTimeout(() => {
      tasks.delete(t);
      t.fn();
    }, t.left);
  };
  function later(ms: number, fn: () => void) {
    const t: Task = { fn, due: 0, left: ms * scale, h: 0 };
    tasks.add(t);
    if (!holds.size) arm(t);
  }
  function hold(why: string, on: boolean) {
    const was = holds.size > 0;
    if (on) holds.add(why);
    else holds.delete(why);
    if (!was && holds.size) {
      for (const t of tasks) {
        window.clearTimeout(t.h);
        t.left = Math.max(0, t.due - now());
      }
    } else if (was && !holds.size) for (const t of tasks) arm(t);
  }
  function clearAll() {
    for (const t of tasks) window.clearTimeout(t.h);
    tasks.clear();
  }
  /** けっかのあとの、きょうのおねがい（すごろくの時計とは別。［もう一回］を押しても取り消さない） */
  const outs = new Set<number>();

  const commit = () => h.push(g && { ...g, ps: g.ps.map((p) => ({ ...p })) });
  const card = (tone: Tone, who: number, sq: number, title: string, text: string, fx = ""): Card => ({ n: ++cardN, who, sq, title: nb(title), text: nb(text), fx, tone });

  function start(colors: readonly number[], shiro: boolean) {
    clearAll();
    holds.delete("ask");
    hist.length = 0;
    const ps: Pl[] = colors.slice(0, 4).map((c) => ({ c, cpu: false, pos: 0, rest: 0, rank: 0, goal: false, rolls: 0 }));
    if (shiro || ps.length < 2) ps.push({ c: -1, cpu: true, pos: 0, rest: 0, rank: 0, goal: false, rolls: 0 });
    g = { id: ++seq, ps, turn: 0, phase: "wait", face: 0, card: null, live: "", ranks: 0, flash: -1, flashN: 0, say: "", news: "" };
    sndStart();
    beginTurn("大原駅前の バス停から 出発！ さいころを ふってね");
  }

  /**
   * その人の番を始める（1 回休みなら、とばす。しろは、ひとこと言って、ひとりでに ふる）。
   * カードは、前の人が止まったマスのまま（読み終わらないうちに消さない）。だれの番かは、上の札とボタンで
   */
  function beginTurn(intro?: string) {
    const gg = g;
    if (!gg) return;
    const p = gg.ps[gg.turn];
    const name = nameOf(p);
    if (p.rest > 0) {
      p.rest = 0;
      gg.phase = "move";
      gg.card = card("rest", gg.turn, p.pos, `${name}は 1 回 休み`, "つぎの 番まで、ひと休み。");
      gg.live = nb(`${name}は 1 回 休み`);
      gg.say = p.cpu ? "すやすや…" : "";
      sndEvent("rest");
      commit();
      later(T.rest, nextTurn);
      return;
    }
    gg.phase = "wait";
    if (DEV) hist.push({ turn: gg.turn, pos: gg.ps.map((x) => x.pos), rest: gg.ps.map((x) => x.rest) });
    gg.live = `${name}の 番`;
    gg.say = p.cpu ? nb(intro ?? CPU_SAY[Math.floor(rnd() * CPU_SAY.length)]) : "";
    if (!p.cpu && intro) gg.card = card("turn", gg.turn, p.pos, `${name}の 番`, intro);
    commit();
    if (p.cpu || (DEV && autoHuman)) later(T.cpu, doRoll);
  }
  /** つぎの、上がっていない人へ */
  function nextTurn() {
    const gg = g;
    if (!gg || gg.phase === "end") return;
    for (let k = 1; k <= gg.ps.length; k++) {
      const i = (gg.turn + k) % gg.ps.length;
      if (!gg.ps[i].goal) {
        gg.turn = i;
        break;
      }
    }
    beginTurn();
  }

  /** 人が［さいころを ふる］を押した（ふれないときは false） */
  function roll() {
    if (!g || g.phase !== "wait" || g.ps[g.turn].cpu) return false;
    doRoll();
    return true;
  }
  function doRoll() {
    const gg = g;
    if (!gg || gg.phase !== "wait") return;
    gg.phase = "roll";
    const n = forced.shift() ?? 1 + Math.floor(rnd() * 6);
    if (reduceMotion()) {
      rolled(n);
      return;
    }
    let k = 0;
    const spin = () => {
      if (g !== gg) return;
      if (k * T.tick >= T.spin) {
        rolled(n);
        return;
      }
      // いまの目と ちがう目を出す
      gg.face = ((Math.max(1, gg.face) + Math.floor(rnd() * 5)) % 6) + 1;
      if (k % 2 === 0) sndTick();
      k++;
      commit();
      later(T.tick, spin);
    };
    spin();
  }
  function rolled(n: number) {
    const gg = g;
    if (!gg) return;
    const who = gg.turn;
    const p = gg.ps[who];
    p.rolls++;
    gg.face = n;
    gg.phase = "move";
    gg.live = nb(`${nameOf(p)}、${n} が 出た`);
    if (p.cpu) gg.say = nb(n === 6 ? "6 だ！ やったー" : n === 1 ? "1 かぁ…" : `${n} だ！`);
    sndDie(n);
    commit();
    later(T.pause, () => walk(who, n, () => arrive(who)));
  }

  /** 1 マスずつ動かす（steps がマイナスなら、もどる） */
  function walk(who: number, steps: number, done: () => void, k = 0) {
    const gg = g;
    if (!gg) return;
    const p = gg.ps[who];
    const dir = steps > 0 ? 1 : -1;
    if (steps === 0 || (dir > 0 && p.pos >= GOAL) || (dir < 0 && p.pos <= 0)) {
      done();
      return;
    }
    p.pos += dir;
    sndHop(p, k, dir < 0);
    commit();
    later(T.hop, () => walk(who, steps - dir, done, k + 1));
  }
  /** みんな（上がっていない人）が、いっしょに 1 マスずつ */
  function walkAll(steps: number, done: () => void, k = 0) {
    const gg = g;
    if (!gg) return;
    if (k >= steps) {
      done();
      return;
    }
    gg.ps.forEach((p) => {
      if (!p.goal && p.pos < GOAL) p.pos++;
    });
    const first = gg.ps.find((p) => !p.goal);
    if (first) sndHop(first, k, false);
    commit();
    later(T.hop, () => walkAll(steps, done, k + 1));
  }

  /** さいころの目だけ進んだ：マスの文か、できごと */
  function arrive(who: number) {
    const gg = g;
    if (!gg) return;
    const p = gg.ps[who];
    if (p.pos >= GOAL) {
      settle(who);
      return;
    }
    const s: Sq = SQUARES[p.pos];
    const head = `${p.pos} マスめ ${s.name}`;
    if (!s.ev) {
      gg.card = card("plain", who, p.pos, head, s.text);
      gg.live = nb(`${p.pos} マスめ、${s.name}。${s.text}`);
      commit();
      later(T.plain, nextTurn);
      return;
    }
    const ev = s.ev;
    gg.card = card(ev.k, who, p.pos, head, s.text, fxLabel(ev));
    gg.flash = p.pos;
    gg.flashN++;
    gg.live = nb(`${p.pos} マスめ、${s.name}。${s.text} ${fxLabel(ev)}`);
    sndEvent(ev.k);
    commit();
    later(T.event, () => effect(who, ev));
  }
  /** できごとの効き目（すすんだ先のできごとは、なし） */
  function effect(who: number, ev: Ev) {
    const gg = g;
    if (!gg) return;
    const p = gg.ps[who];
    const then = () => later(T.after, () => settle(who));
    switch (ev.k) {
      case "go":
        walk(who, ev.n ?? 1, then);
        return;
      case "back":
        walk(who, -(ev.n ?? 1), then);
        return;
      case "all":
        walkAll(ev.n ?? 1, then);
        return;
      case "warp":
        p.pos = Math.min(GOAL, ev.to ?? p.pos);
        gg.flash = p.pos;
        gg.flashN++;
        sndWarp();
        commit();
        then();
        return;
      case "rest":
        p.rest = 1;
        later(T.after, nextTurn);
        return;
      case "again":
        later(T.after, () => beginTurn(p.cpu ? "もう 1 回！ えいっ" : undefined));
        return;
    }
  }
  /** 動いたあと：ゴールした人に順位をつける（動いた人から、じゅんばんに）。だれも上がらなければ、つぎの人へ */
  function settle(who: number) {
    const gg = g;
    if (!gg) return;
    const fin: number[] = [];
    for (let k = 0; k < gg.ps.length; k++) {
      const i = (who + k) % gg.ps.length;
      const p = gg.ps[i];
      if (!p.goal && p.pos >= GOAL) {
        p.pos = GOAL;
        p.goal = true;
        p.rank = ++gg.ranks;
        fin.push(i);
      }
    }
    if (!fin.length) {
      nextTurn();
      return;
    }
    const names = fin.map((i) => `${nameOf(gg.ps[i])}（${gg.ps[i].rank} ばん）`).join("・");
    const last = gg.ps.filter((p) => !p.goal).length <= 1;
    gg.phase = "move";
    gg.card = card("goal", fin[0], GOAL, `ゴール！ ${names}`, SQUARES[GOAL].text);
    gg.flash = GOAL;
    gg.flashN++;
    gg.live = nb(`${names}、ゴール！`);
    if (!last) sndGoal(false);
    commit();
    // 人が 1 ばんで ゴールした、その時に（このあと やめても、見つけたまま）
    const top = fin.find((i) => gg.ps[i].rank === 1);
    if (top !== undefined && !gg.ps[top].cpu) unlock("sugoroku");
    if (last) later(T.last, end);
    else later(T.goal, nextTurn);
  }
  /** のこりの人は進んだ順に。記録・けっか・お祝い。きょうのおねがいは、けっかが出てから */
  function end() {
    const gg = g;
    if (!gg) return;
    gg.ps
      .map((_, i) => i)
      .filter((i) => !gg.ps[i].goal)
      .sort((a, b) => gg.ps[b].pos - gg.ps[a].pos || a - b)
      .forEach((i) => {
        gg.ps[i].rank = ++gg.ranks;
      });
    const first = gg.ps.find((p) => p.rank === 1) ?? gg.ps[0];
    const before = getRec();
    const human = !first.cpu;
    gg.news = human ? (before.wins === 0 ? "first" : first.rolls < before.best ? "best" : "") : "";
    saveRec({ v: 1, plays: before.plays + 1, wins: before.wins + (human ? 1 : 0), best: human ? (before.best ? Math.min(before.best, first.rolls) : first.rolls) : before.best });
    gg.phase = "end";
    gg.card = null;
    const order = [...gg.ps].sort((a, b) => a.rank - b.rank);
    gg.live = nb(`けっか。${order.map((p) => `${p.rank} ばん ${nameOf(p)}`).join("、")}。`);
    sndGoal(true);
    h.want("res");
    commit();
    if (!reduceMotion()) h.party();
    const t = window.setTimeout(() => {
      outs.delete(t);
      track("sugoroku");
    }, 600);
    outs.add(t);
  }

  function quit() {
    clearAll();
    holds.delete("ask");
    g = null;
    h.push(null);
  }
  function destroy() {
    clearAll();
    for (const t of outs) window.clearTimeout(t);
    outs.clear();
    g = null;
  }

  const dev = {
    /** つぎから出る目を決める（例：force(6, 6, 3)。前に決めた目は消える） */
    force: (...ns: number[]) => {
      forced.splice(0, forced.length, ...ns.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6));
      return forced.length;
    },
    /** 時間の速さ（0.05 で 20 倍速。1 で もとどおり） */
    fast: (k = 0.05) => (scale = k > 0 ? k : 1),
    /** 人の番も、ひとりでに ふる */
    auto: (on = true) => {
      autoHuman = on;
      if (on && g && g.phase === "wait" && !g.ps[g.turn].cpu) later(T.cpu, doRoll);
      return on;
    },
    /** 画面を通さずに始める（色は 0〜7。shiro で しろも） */
    start: (colors: number[] = [0], shiro = true) => {
      h.want("dice");
      start(colors, shiro);
    },
    peek: () =>
      g && {
        phase: g.phase,
        turn: g.turn,
        card: g.card && { tone: g.card.tone, title: g.card.title, fx: g.card.fx },
        ps: g.ps.map((p) => ({ name: nameOf(p), pos: p.pos, rank: p.rank, goal: p.goal, rest: p.rest, rolls: p.rolls })),
      },
    /** 番が来たときの みんなの場所の記録（はじめから） */
    hist: () => hist.map((x) => ({ ...x })),
    squares: () => SQUARES.map((s, i) => ({ i, name: s.name, text: s.text, ev: s.ev ?? null, fx: s.ev ? fxLabel(s.ev) : "" })),
  };
  return { start, roll, quit, hold, destroy, dev: DEV ? dev : undefined };
}

/* ───── 紙ふぶき（けっか。8 色） ───── */

type Piece = { x: number; w: number; c: number; d: number; t: number; sx: number; rot: number };
function makePieces(n = 56): Piece[] {
  const f = (a: number, b: number) => a + Math.floor(rnd() * b);
  return Array.from({ length: n }, (_, k) => ({ x: rnd() * 100, w: f(6, 5), c: k % 8, d: f(0, 1200), t: f(2200, 1400), sx: f(-35, 70), rot: f(-450, 900) }));
}
function Confetti({ pieces }: { pieces: readonly Piece[] }) {
  return (
    <div className="hs-sg-confetti" aria-hidden="true">
      {pieces.map((p, k) => {
        const st = { left: `${p.x}%`, width: p.w, height: p.w + (k % 2) * 4, background: DYES[p.c], animationDelay: `${p.d}ms`, animationDuration: `${p.t}ms`, "--sx": `${p.sx}px`, "--rot": `${p.rot}deg` };
        return <i key={k} style={st as CSSProperties} />;
      })}
    </div>
  );
}

/* ───── 画面の部品 ───── */

/** こま（白い紙の子。はちまきは、その人の色。しろは白） */
function Token({ p, size = 20, className }: { p: Pl; size?: number; className?: string }) {
  return <Pixels rows={p.cpu ? PIECE_WHITE : PIECE} size={size} className={className} style={p.cpu ? undefined : { color: colorOf(p) }} />;
}
/** マスの絵（1 マスを CSS の --px の大きさで。ちょうどの倍なので、にじまない） */
function Icon({ s, className = "hs-sg-ic" }: { s: Sq; className?: string }) {
  const w = Math.max(...s.icon.map((r) => r.length));
  return <Pixels rows={s.icon} size={w * 2} className={className} style={{ "--w": w, color: s.tint } as CSSProperties} />;
}

/** まがりくねった道の、マスの場所（cols 列。行ごとに向きがかわる）と、つぎのマスへの向き（r・l・d） */
function cell(i: number, cols: number) {
  const r = Math.floor(i / cols);
  const k = i % cols;
  const d = i >= GOAL ? "" : k === cols - 1 ? "d" : r % 2 ? "l" : "r";
  return { r: r + 1, c: (r % 2 ? cols - 1 - k : k) + 1, d };
}
const CELLS = SQUARES.map((_, i) => {
  const [a, b, z] = [cell(i, 5), cell(i, 6), cell(i, 10)];
  return {
    style: { "--r5": a.r, "--c5": a.c, "--r6": b.r, "--c6": b.c, "--r10": z.r, "--c10": z.c } as CSSProperties,
    dirs: [a.d && `a5-${a.d}`, b.d && `a6-${b.d}`, z.d && `a10-${z.d}`].filter(Boolean).join(" "),
  };
});

function Board({ ps, turn, flash, flashN, live }: { ps: readonly Pl[]; turn: number; flash: number; flashN: number; live: boolean }) {
  return (
    <div className="hs-sg-bwrap">
      <ol className="hs-sg-board" aria-label="すごろくの 盤（30 マス）">
        {SQUARES.map((s, i) => {
          const here = ps.map((p, k) => ({ p, k })).filter((x) => x.p.pos === i);
          const tone = i === 0 ? "k-start" : i === GOAL ? "k-goal" : s.ev ? `k-${s.ev.k}` : "";
          const cur = live && ps[turn]?.pos === i;
          return (
            <li key={i} className={`hs-sg-sq ${tone} ${CELLS[i].dirs}${cur ? " is-here" : ""}`} style={CELLS[i].style}>
              <span className="hs-sg-no" aria-hidden="true">{i === 0 ? "スタート" : i === GOAL ? "ゴール" : i}</span>
              <Icon s={s} />
              {s.ev && <span className="hs-sg-bdg" aria-hidden="true">{badgeOf(s.ev)}</span>}
              <span className="sr-only">
                {nb(`${i} マスめ ${s.name}。${s.ev ? fxLabel(s.ev) : ""}`)}
                {here.length > 0 && `（${here.map((x) => nameOf(x.p)).join("・")}が いる）`}
              </span>
              {flash === i && <i key={flashN} className="hs-sg-fl" aria-hidden="true" />}
              {here.map(({ p, k }) => (
                <span key={k} className={`hs-sg-tk s${k}${live && k === turn ? " is-now" : ""}`} aria-hidden="true">
                  <Token p={p} />
                </span>
              ))}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** いまの番と、みんなの いる マス */
function TurnBar({ g }: { g: Game }) {
  const p = g.ps[g.turn];
  const end = g.phase === "end";
  return (
    <div className="hs-sg-turn">
      <p key={end ? "end" : g.turn} className="hs-sg-now" style={{ "--c": end ? "#f7d03a" : colorOf(p) } as CSSProperties}>
        {!end && <Token p={p} size={30} className="hs-sg-now-i" />}
        {end ? (
          <span>けっか はっぴょう</span>
        ) : (
          <span>
            <span className="keep">{nameOf(p)}の</span> <span className="keep">番</span>
          </span>
        )}
      </p>
      <ol className="hs-sg-players" aria-label="じゅんばんと、いる マス">
        {g.ps.map((q, i) => (
          <li key={i} className={!end && i === g.turn ? "is-now" : undefined} style={{ "--c": colorOf(q) } as CSSProperties}>
            <Token p={q} size={20} />
            <span className="sr-only">{`${nameOf(q)}：`}</span>
            {(q.goal || q.pos > 0) && <b>{q.goal ? nb(`${q.rank} ばん`) : q.pos}</b>}
            <span className="sr-only">{q.goal ? "で ゴール" : q.pos === 0 ? "（スタート）" : " マスめ"}</span>
            {q.rest > 0 && <small>休み</small>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function CardView({ c, ps }: { c: Card; ps: readonly Pl[] }) {
  const p = ps[c.who];
  const who = c.tone !== "turn" && c.tone !== "goal" && c.tone !== "rest";
  return (
    <div className={`hs-sg-card is-${c.tone}`}>
      <span className="hs-sg-card-i" aria-hidden="true">
        {c.tone === "turn" ? <Token p={p} size={40} /> : <Icon s={SQUARES[c.sq]} className="hs-sg-ic is-big" />}
      </span>
      <p className="hs-sg-card-h">
        {who && <Token p={p} size={22} className="hs-sg-card-who" />}
        {who && <span className="sr-only">{`${nameOf(p)}：`}</span>}
        {c.title}
      </p>
      <p className="hs-sg-card-t">{c.text}</p>
      {c.fx && <p className="hs-sg-card-fx">{c.fx}</p>}
    </div>
  );
}

function Result({ g, resRef, onAgain, onChange }: { g: Game; resRef: RefObject<HTMLParagraphElement | null>; onAgain: () => void; onChange: () => void }) {
  const order = [...g.ps].sort((a, b) => a.rank - b.rank);
  const first = order[0];
  return (
    <div className="hs-sg-res">
      <p ref={resRef} className="hs-sg-res-h" tabIndex={-1}>
        <Pixels rows={SQUARES[GOAL].icon} size={42} className="hs-sg-res-i" />
        <span>{nb(`${nameOf(first)}の 1 ばん！`)}</span>
      </p>
      <p className="hs-sg-res-msg">{first.cpu ? "えへへ、しろの かち。もう一回 あそぼう！" : nb("おめでとう！ 夢中アワードに 1 ばんで ゴール！")}</p>
      {g.news && <p className="hs-sg-res-new">{g.news === "first" ? nb("はじめての 1 ばん！") : "いちばん はやい ゴールを こうしん！"}</p>}
      <ol className="hs-sg-rank">
        {order.map((p) => (
          <li key={p.c} className={p.rank === 1 ? "is-1" : undefined} style={{ "--c": colorOf(p) } as CSSProperties}>
            <span className="hs-sg-rk">
              {p.rank}<small>ばん</small>
            </span>
            <span className="hs-sg-rn">
              <Token p={p} size={30} />
              <span>{nameOf(p)}</span>
            </span>
            <span className="hs-sg-rd">{p.goal ? nb(`さいころ ${p.rolls} 回で ゴール`) : nb(`ゴールまで あと ${GOAL - p.pos} マス`)}</span>
          </li>
        ))}
      </ol>
      <div className="hs-sg-res-bar">
        <button type="button" className="hm-btn hm-btn--main hs-sg-big" onClick={onAgain}>
          もう一回
        </button>
        <button type="button" className="hm-btn hs-sg-big" onClick={onChange}>
          メンバーを かえる
        </button>
      </div>
    </div>
  );
}

/** はじめの画面：あそぶ人の色（押した順）・しろ・［はじめる］・記録 */
function Setup(props: { pick: readonly number[]; shiro: boolean; note: string; rec: Rec; found: boolean; goRef: RefObject<HTMLButtonElement | null>; onToggle: (i: number) => void; onShiro: () => void; onGo: () => void }) {
  const { pick, shiro, note, rec: r, found, goRef, onToggle, onShiro, onGo } = props;
  const solo = pick.length === 1;
  const withShiro = solo || shiro;
  const names = [...pick.map((i) => `${COLOR_NAMES[i]}バンダナ`), ...(withShiro ? ["しろ"] : [])];
  return (
    <div className="hs-sg-setup">
      <p className="hs-sg-q" id="hs-sg-q">
        <span className="keep">あそぶ 人の バンダナを、</span>
        <span className="keep">じゅんばんに えらんでね</span>
        <span className="keep">{nb("（1〜4 人）")}</span>
      </p>
      <div className="hs-sg-colors" role="group" aria-labelledby="hs-sg-q">
        {DYES.map((c, i) => {
          const k = pick.indexOf(i);
          return (
            <button key={c} type="button" className="hs-sg-sw" aria-pressed={k >= 0} style={{ "--c": c } as CSSProperties} onClick={() => onToggle(i)}>
              <Pixels rows={PIECE} size={30} style={{ color: c }} />
              <span className="hs-sg-sw-t">{COLOR_NAMES[i]}</span>
              {k >= 0 && <b className="hs-sg-sw-no">{nb(`${k + 1} ばんめ`)}</b>}
            </button>
          );
        })}
      </div>
      <button type="button" className="hs-sg-shiro-t" aria-pressed={withShiro} aria-disabled={solo || undefined} onClick={onShiro}>
        <Pixels rows={PIECE_WHITE} size={30} />
        <span>しろも いっしょに</span>
        <span className="hs-sg-check" aria-hidden="true">{withShiro ? "✓" : ""}</span>
      </button>
      <p className={note ? "hs-sg-order is-note" : "hs-sg-order"}>
        {note ? (
          note
        ) : pick.length === 0 ? (
          nb("バンダナを 1 つ 以上 えらんでね")
        ) : (
          <>
            {solo && <span className="keep">1 人の ときは、しろも いっしょ。</span>}
            <span className="keep">じゅんばん：</span>
            {names.map((n, k) => (
              <span key={n}>
                {k > 0 && " "}
                <span className="keep">{k > 0 ? `→ ${n}` : n}</span>
              </span>
            ))}
          </>
        )}
      </p>
      <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-sg-go" aria-disabled={pick.length === 0 || undefined} onClick={onGo}>
        すごろくを はじめる
      </button>
      {r.plays > 0 && (
        <ul className="hs-sg-stats">
          {[["あそんだ 回数", r.plays], ["人が 1 ばん", r.wins], ["いちばん はやい ゴール", r.best]].map(([t, n]) => (
            <li key={t}>
              <span>{nb(String(t))}</span>
              <b>{n || "−"}</b>
              <small>{n ? "回" : ""}</small>
            </li>
          ))}
        </ul>
      )}
      <p className={found ? "hs-sg-tease is-found" : "hs-sg-tease"}>
        {found ? (
          <>
            <span className="keep">{nb("ひみつ「すごろくの 1 番」、")}</span>
            <span className="keep">見つけました！</span>
          </>
        ) : (
          <>
            <span className="keep">人が 1 ばんで ゴールすると、</span>
            <span className="keep">{nb("ひみつが 1 つ 見つかるよ。")}</span>
          </>
        )}
      </p>
    </div>
  );
}

/* ───── すごろく ───── */

/** この画面のあいだだけ、前の選び方をおぼえる（開き直すと、赤バンダナ 1 人から） */
let lastPick: readonly number[] = [0];
let lastShiro = true;

function Sugoroku() {
  const r = useRec();
  const found = !!useSaved().found.sugoroku;
  const [g, setG] = useState<Game | null>(null);
  const [pick, setPick] = useState<readonly number[]>(() => lastPick);
  const [shiro, setShiro] = useState(() => lastShiro);
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState(false);
  const [party, setParty] = useState<{ k: number; pieces: Piece[] } | null>(null);
  const eng = useRef<Engine | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const diceRef = useRef<HTMLButtonElement>(null);
  const resRef = useRef<HTMLParagraphElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  /** 描いたあとに、フォーカスを移す所 */
  const want = useRef<Want>(null);

  useEffect(() => {
    const e = createEngine({
      push: setG,
      party: () => setParty((x) => ({ k: (x?.k ?? 0) + 1, pieces: makePieces() })),
      want: (w) => {
        want.current = w;
      },
    });
    eng.current = e;
    // ほかのタブ・アプリへ移ったら、すごろくの時計を止める（もどったら、続きから）
    const onVis = () => e.hold("hidden", document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV && e.dev) wnd.__muchuSugoroku = e.dev;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (DEV) delete wnd.__muchuSugoroku;
      e.destroy();
      eng.current = null;
    };
  }, []);

  const stepKey = g ? `${g.id}:${g.phase === "end" ? "end" : "play"}` : "setup";
  useEffect(() => {
    const w = want.current;
    if (!w) return;
    want.current = null;
    const el = w === "dice" ? diceRef.current : w === "res" ? resRef.current : w === "go" ? goRef.current : noRef.current;
    const box = boxRef.current;
    if (!el || !box) return;
    el.focus({ preventScroll: true });
    if (w === "no") return;
    const behavior: ScrollBehavior = reduceMotion() ? "auto" : "smooth";
    if (w === "res") {
      const b = el.getBoundingClientRect();
      if (b.top < 60 || b.bottom > window.innerHeight - 80) el.scrollIntoView({ block: "center", behavior });
      return;
    }
    // はじめたとき・やめたとき：すごろくの上が画面の上（上の帯のうら）に切れていたら（または、ずっと下にあったら）、上を画面の上へ
    const b = box.getBoundingClientRect();
    if (b.top < 64 || b.top > window.innerHeight * 0.5) box.scrollIntoView({ block: "start", behavior });
  }, [stepKey, ask]);

  const toggle = (i: number) => {
    if (pick.includes(i)) {
      setPick(pick.filter((x) => x !== i));
      setNote("");
    } else if (pick.length < 4) {
      setPick([...pick, i]);
      setNote("");
    } else setNote(nb("4 人までです。ほかの 色を 1 つ はずしてね。"));
  };
  const begin = (members: readonly number[]) => {
    if (!members.length) return;
    primeAudio();
    lastPick = members;
    lastShiro = shiro;
    setAsk(false);
    setParty(null);
    setNote("");
    want.current = "dice";
    if (eng.current) eng.current.start(members, shiro || members.length < 2);
  };
  const roll = () => {
    primeAudio();
    if (eng.current) eng.current.roll();
    else setG(null);
  };
  const askQuit = () => {
    eng.current?.hold("ask", true);
    want.current = "no";
    setAsk(true);
  };
  const keepOn = () => {
    eng.current?.hold("ask", false);
    want.current = "dice";
    setAsk(false);
  };
  const toSetup = () => {
    setAsk(false);
    setParty(null);
    want.current = "go";
    if (eng.current) eng.current.quit();
    else setG(null);
  };

  // すごろくの中で、ボタンの外を選んでいるとき（盤を押したあとなど）：スペース・Enter でも ふる（押しっぱなしでは ふらない）
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== " " && e.key !== "Enter") || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    if (!g || g.phase === "end" || ask) return;
    e.preventDefault();
    if (!e.repeat) roll();
  };

  const p = g ? g.ps[g.turn] : null;
  const canRoll = !!g && !!p && g.phase === "wait" && !p.cpu && !ask;
  const preview: Pl[] = [...pick, ...(pick.length < 2 || shiro ? [-1] : [])].map((c) => ({ c, cpu: c < 0, pos: 0, rest: 0, rank: 0, goal: false, rolls: 0 }));

  return (
    <div ref={boxRef} className="hs-sg-box" onKeyDown={onKey} tabIndex={g ? -1 : undefined}>
      {g && <TurnBar g={g} />}
      <Board ps={g ? g.ps : preview} turn={g ? g.turn : -1} flash={g ? g.flash : -1} flashN={g ? g.flashN : 0} live={!!g && g.phase !== "end"} />
      {!g && <Setup pick={pick} shiro={shiro} note={note} rec={r} found={found} goRef={goRef} onToggle={toggle} onShiro={() => setShiro(pick.length > 1 ? !shiro : shiro)} onGo={() => begin(pick)} />}
      {g && p && g.phase !== "end" && (
        <div className="hs-sg-ctl">
          {/* さいころは盤のすぐ下（カードの長さが変わっても、ボタンが動かないように）。広い画面は、カードの右 */}
          <div className="hs-sg-dicebar">
            <span className={g.phase === "roll" ? "hs-sg-die is-rolling" : "hs-sg-die"} aria-hidden="true">
              <Pixels rows={DICE[(g.face || 1) - 1]} size={56} />
            </span>
            <button ref={diceRef} type="button" className={p.cpu ? "hm-btn hm-btn--main hs-sg-roll is-say" : "hm-btn hm-btn--main hs-sg-roll"} aria-disabled={!canRoll || undefined} onClick={roll}>
              {p.cpu ? <Pixels rows={SHIRO_BIG} size={36} className="hs-sg-roll-i" /> : <Token p={p} size={26} className="hs-sg-roll-i" />}
              <span>{p.cpu ? `しろ「${g.say || "…"}」` : canRoll ? "さいころを ふる" : g.phase === "roll" ? "ころころ…" : "まってね…"}</span>
            </button>
          </div>
          {g.card && <CardView key={g.card.n} c={g.card} ps={g.ps} />}
          {ask ? (
            <div className="hs-sg-ask" role="group" aria-labelledby="hs-sg-ask-t">
              <p id="hs-sg-ask-t">
                <span className="keep">とちゅうで やめますか？</span> <span className="keep">いまの すごろくは きえます。</span>
              </p>
              <button type="button" className="hm-btn hs-sg-ask-b" onClick={toSetup}>
                やめる
              </button>
              <button ref={noRef} type="button" className="hm-btn hm-btn--main hs-sg-ask-b" onClick={keepOn}>
                つづける
              </button>
            </div>
          ) : (
            <button type="button" className="hs-sg-quit" onClick={askQuit}>
              やめる
            </button>
          )}
        </div>
      )}
      {g && g.phase === "end" && <Result g={g} resRef={resRef} onAgain={() => begin(lastPick)} onChange={toSetup} />}
      {party && <Confetti key={party.k} pieces={party.pieces} />}
      <p className="sr-only" aria-live="polite">
        {g ? g.live : note}
      </p>
    </div>
  );
}

export function SecretSugoroku() {
  return (
    <section className="hm-sec hs-sg" aria-labelledby="hs-sg-h">
      <div className="hm-wrap">
        <h2 id="hs-sg-h" className="hm-h2 px-title">
          夢中万博
          <wbr />
          すごろく
        </h2>
        <p className="hm-lead">
          <span className="keep">あの日の 一日を、</span>
          <span className="keep">すごろくで もう一度。</span>{" "}
          <span className="keep">大原駅前の バス停から、</span>
          <span className="keep">ゴールの 夢中アワードまで。</span>{" "}
          <span className="keep">{nb("1〜4 人と、しろで あそべます。")}</span>
        </p>
        <Sugoroku />
        <div className="hs-sg-foot">
          <p className="hs-sg-keys">
            <span className="keep">スペースキーか Enter でも、</span>
            <span className="keep">さいころを ふれます。</span>
          </p>
          <SoundSwitch className="hs-sg-sound" />
        </div>
      </div>
    </section>
  );
}
