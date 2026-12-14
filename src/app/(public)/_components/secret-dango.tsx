"use client";

/*
 * しろの だんごや（ひみつのホーム）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * だいに たてた くし（1 本に だんご 4 こまで）。くしを おすと 上の だんごが もちあがって ぷるぷる。ほかの くしを おすと そこへ のる。
 * - もちあがるのは 上の おなじ 色の ひとかたまり ぜんぶ（小さい 子も 手が 少なく、「おなじ 色は いっしょに うごく」と すぐ わかる）。
 *   のせる くしは、から か、上が おなじ 色で あいている くし（はいる だけ。のこりは もとの くしへ）。
 *   ちがう 色の くしを おすと、そちらを もちあげる（ことばで おしえる）。決まりと とく 道具は secret-dango-engine.ts、もんだいは secret-dango-data.ts
 * - 4 こ そろうと できあがり：たれで ぴかっと 光って、おさらに 1 本 とんでいく・その 色の 和音。ぜんぶ できたら しろが ひとくち（もぐもぐ）
 * - もんだい 20（2 色 3 本 → 8 色 10 本）と「きょうの だんご」（日づけで きまる）。てほん（いちばん 少ない 手）いない ★★★
 * - おきゃくさん（バンダナの 色＝ちゅうもん）：「ピンクの だんご ください！」。その 色を いちばん さいしょに しあげると「ちゅうもん どおり」
 * - おまけ：できあがった じゅんが ドレミの じゅんなら メロディ・つづけて できたら「れんぞく」・6 もん目は はなみだんご（さくらが ちる）・
 *   20 もん目は にじいろの パレード・しろを おすと おしゃべり
 * - ［もどす］（なんかいでも）［はじめから］［ヒント］（A* で つぎの 1 手。とけない 所まで 来ていたら「もどそう」）。1 もん目は はじめての ときだけ やじるしで あんない
 * - ほうび：記録は できた とき すぐ。けっかの 札が 出て 0.8 秒後（それより 早く ほかの もんだい・ページを はなれるなら そのとき）に、
 *   この ページで はじめての「できた」なら track("dango")・その もんだいで はじめてなら addCoins(1)（20 もんだけ。paid で 1 回）・20 もん目なら unlock("dango")
 * - 記録は その端末だけ（localStorage の muchu-dango。{ v: 1, cleared: できた もんだい, best: { もんだい: いちばん 少ない 手 }, paid: コインを わたした もんだい,
 *   daily: きょうの だんごが できた 日 }）。読めない・書けない ブラウザでも あそべる
 * - うごきは CSS と WAAPI だけ（rAF なし）。はじめは 箱だけ（くしは 章が 近づいてから）。遠く・白紙の 演出の あいだは ぷるぷるを とめる
 * - キー：数字キー（1〜9・0）で くし・矢印で えらぶ・Enter／Space で もつ／のせる・Esc で おろす・U で もどす・H で ヒント
 * - 確かめる用（手元の 画面だけ）：window.__muchuDango（state()・level(n)・move(a, b)・hint()・solve(ms)）
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { useDay } from "./secret-day";
import { amountOf, apply, canMove, dailyOf, isClear, isDone, isStuck, runOf, search, type Board, type Move } from "./secret-dango-engine";
import { LEVELS, NAME, NOTE, starsOf } from "./secret-dango-data";
import { makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-dango.css";

const DEV = process.env.NODE_ENV !== "production";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の 人だけ）。ns は 高さ（ド＝0）、gap 秒ずつ、at 秒 あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0, bus?: Bus | null) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap));
}
const DAILY = 0;
const ORDER = [...LEVELS.map((l) => l.n), DAILY];
const LAST = LEVELS[LEVELS.length - 1].n;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
/** ミリ秒：たべる まで・けっかの 札まで・おねがいまで・札の ボタンを 押せるまで */
const T = { eat: 900, show: 1750, pay: 800, arm: 450 };
const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
/** この ページで もう おねがいを 数えたか（1 回だけ） */
let tracked = false;

/* ───── その端末だけの 記録（localStorage の muchu-dango） ───── */

const KEY = "muchu-dango";
type Rec = { v: 1; cleared: number[]; best: Record<string, number>; paid: number[]; daily: string };
const NO_REC: Rec = { v: 1, cleared: [], best: {}, paid: [], daily: "" };
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const ns = (x: unknown) => (Array.isArray(x) ? LEVELS.map((l) => l.n).filter((n) => x.includes(n)) : []);
    const src = o.best && typeof o.best === "object" ? (o.best as Record<string, unknown>) : {};
    const best: Record<string, number> = {};
    for (const l of LEVELS) {
      const v = src[l.n];
      if (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 10_000) best[l.n] = v;
    }
    const day = typeof o.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.daily) ? o.daily : "";
    return { v: 1, cleared: ns(o.cleared), best, paid: ns(o.paid), daily: day };
  } catch {
    return NO_REC;
  }
}
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const getRec = () => (recNow ??= readRec());
function saveRec(p: Partial<Rec>) {
  recNow = { ...getRec(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(recNow));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
/** もんだいの ほし（いちばん 少ない 手で。0 は 未クリア） */
const starsFor = (rec: Rec, id: number) => {
  const b = rec.best[id];
  const l = LEVELS.find((x) => x.n === id);
  return b && l ? starsOf(b, l.par) : rec.cleared.includes(id) ? 1 : 0;
};

/* ───── もんだい ───── */

type Lv = { id: number; name: string; board: Board; par: number; order: string; hanami: boolean; day: string };
const dailyMemo = new Map<string, ReturnType<typeof dailyOf>>();
function lvOf(id: number): Lv {
  if (id === DAILY) {
    const day = todayKey();
    const d = dailyMemo.get(day) ?? dailyOf(day);
    dailyMemo.set(day, d);
    return { id, name: "きょうの だんご", board: d.board, par: d.par, order: d.order, hanami: false, day };
  }
  const l = LEVELS.find((x) => x.n === id) ?? LEVELS[0];
  return { id: l.n, name: l.name, board: l.board, par: l.par, order: l.order ?? "", hanami: !!l.hanami, day: "" };
}
const dayLabel = (day: string) => (day ? `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}` : "");
/** つぎの 1 手（とけない ときは "none"・さがしきれない ときは null） */
function nextMove(b: Board): Move | "none" | null {
  for (const w of [1, 3]) {
    const s = search(b, w);
    const r = s.step(20_000);
    if (r === "found") return s.path()[0] ?? null;
    if (r === "none") return "none";
  }
  return null;
}
const isMove = (m: Move | "none" | null): m is Move => m !== null && m !== "none";

/* ───── 遊びの 中身 ───── */

type Phase = "play" | "clear" | "done";
type Pt = { x: number; y: number };
/** うごいた だんご（画面が 前の 場所から とばす） */
type Fly = { n: number; to: number; k: number; at: readonly Pt[] };
type Res = { stars: number; moves: number; first: boolean; better: boolean; coin: boolean; order: boolean; tune: boolean; last: boolean };
type Snap = {
  lv: Lv; board: Board; hist: readonly (readonly [number, number, number])[]; plate: readonly string[]; sel: number; hint: Move | null;
  phase: Phase; res: Res | null; armed: boolean; say: string; who: "me" | "guest"; mood: "" | "happy" | "eat"; live: string;
  fly: Fly | null; pop: { n: number; i: number } | null; no: { n: number; i: number } | null; bite: number; ready: boolean; list: boolean; away: boolean; chat: number;
  /** ここからは とけない（もどす を 光らせる） */
  dead: boolean;
};
type Hooks = { measure: (i: number, k: number) => Pt[] };
const CHAT = ["だんごは まるい ほど おいしいよ", "8\u00a0色 ぜんぶ そろえて みてね", "しろも だんご だいすき！", "もどすは なんかいでも いいよ", "ドレミの じゅんに できると…？", "おさらが いっぱいに なるかな"];
const SHOP = ["いらっしゃい！ おなじ 色を 1\u00a0本に そろえよう", "きょうも おいしく つくろうね", "4\u00a0こ そろうと できあがり！"];

function createGame() {
  const subs = new Set<() => void>();
  const owe = { track: false, unlock: false, coin: 0 };
  let hooks: Hooks | null = null;
  let [showT, payT, armT, eatT, autoT, deadT] = [0, 0, 0, 0, 0, 0];
  let [far, held, ev, doneAt] = [false, false, 0, -9];
  let bus: Bus | null = null;

  const blank = (id: number, prev?: Snap): Snap => {
    const lv = lvOf(id);
    return {
      lv, board: lv.board, hist: [], plate: [], sel: -1, hint: null, phase: "play", res: null, armed: false, say: "", who: "me", mood: "", live: "",
      fly: null, pop: null, no: null, bite: -1, ready: prev?.ready ?? false, list: false, away: prev?.away ?? false, chat: prev?.chat ?? 0, dead: false,
    };
  };
  let snap = blank(1);
  const set = (p: Partial<Snap>) => {
    snap = { ...snap, ...p };
    for (const f of subs) f();
  };
  /** ふきだし（who が いう）と、読みあげ（live。なければ おなじ ことば） */
  const tell = (say: string, who: "me" | "guest" = "me", live = say) => set({ say, who, live: snap.live === live ? `${live}\u00a0` : live });
  const live = () => snap.phase === "play" && snap.ready && !snap.list;
  const topC = (s: string) => s[s.length - 1];
  /** 1 もん目を はじめて あそぶ ときは、つぎの 手を いつも やじるしで */
  const tutor = () => snap.lv.id === 1 && !getRec().cleared.includes(1) && snap.phase === "play";
  function guide() {
    if (!tutor()) return;
    const m = nextMove(snap.board);
    set({ hint: isMove(m) ? m : null });
  }
  function greet() {
    const lv = snap.lv;
    if (lv.order) return tell(`${NAME[lv.order]}の だんご ください！`, "guest", `おきゃくさんの ちゅうもん：${NAME[lv.order]}の だんご ください！ ${NAME[lv.order]}を さいしょに しあげよう。`);
    if (tutor()) return tell("やじるしの くしを おしてね！");
    if (lv.hanami) return tell("はなみの きせつ！ ピンク・しろ・緑");
    if (lv.id === DAILY) return tell(`きょうの だんごだよ！（${dayLabel(lv.day)}）`);
    tell(SHOP[lv.id % SHOP.length]);
  }

  /** もちあげる（why：その 前に のせられなかった わけ。読みあげにも つける） */
  function lift(i: number, why = "") {
    const s = snap.board[i];
    ring("pluck", 0.32, [NOTE[topC(s)]]);
    set({ sel: i, hint: snap.hint && (snap.hint[0] === i || tutor()) ? snap.hint : null });
    if (tutor()) tell("つぎは、やじるしの くしを おしてね");
    else set({ live: `${why ? `${why.replace(/[！。]$/, "")}。` : ""}くし ${i + 1}の ${NAME[topC(s)]} ${nb(runOf(s), "こ")}を もったよ。` });
  }
  /** だめ（くしを ゆらす） */
  function nope(i: number, why: string) {
    ring("chip", 0.12, [-5, -9], 0.07);
    ev++;
    set({ no: { n: ev, i } });
    tell(why);
  }
  function tap(i: number) {
    if (!live()) return;
    const b = snap.board;
    const s = b[i];
    const a = snap.sel;
    if (s === undefined) return;
    if (a < 0) {
      if (!s) return nope(i, "からっぽの くしだよ。だんごの ある くしを おしてね");
      if (isDone(s)) return nope(i, `${NAME[s[0]]}の だんごは もう できあがり！`);
      return lift(i);
    }
    if (a === i) {
      ring("pluck", 0.14, [NOTE[topC(s)] - 12]);
      set({ sel: -1, live: "だんごを おろしたよ。" });
      return;
    }
    if (canMove(b, a, i)) return move(a, i);
    if (isDone(s)) return nope(i, "できあがった くしには のせられないよ");
    const why = s.length >= 4 ? "その くしは いっぱい！" : "ちがう 色の 上には のせられないよ";
    nope(i, why);
    lift(i, why);
  }
  function move(a: number, i: number) {
    const b = snap.board;
    const k = amountOf(b, a, i);
    const c = topC(b[a]);
    const at = hooks?.measure(a, k) ?? [];
    const board = apply(b, a, i);
    const hist = [...snap.hist, [a, i, k] as const];
    const fresh = board.flatMap((s, j) => (isDone(s) && !snap.plate.includes(s[0]) ? [j] : []));
    ev++;
    window.clearTimeout(deadT);
    set({ board, hist, sel: -1, hint: null, fly: { n: ev, to: i, k, at }, bite: -1, dead: false });
    ring("pop", 0.24, Array<number>(k).fill(NOTE[c] + 12), 0.07, 0.2);
    for (const j of fresh) complete(j, hist.length);
    if (isClear(board)) return clearNow();
    if (isStuck(board)) {
      set({ dead: true });
      tell("うごかせないね… ［もどす］で もどろう");
    } else {
      if (!fresh.length) set({ live: `${NAME[c]} ${nb(k, "こ")}を くし ${i + 1}へ。${nb(hist.length, "かい")}。` });
      // とんでいる あいだは 待って、ここから とけるか しらべる（小さい だいなら すぐ わかる。大きい だいは わかる ときだけ）
      deadT = window.setTimeout(() => look(hist.length), calm() ? 60 : 480);
    }
    guide();
  }
  /** n 手目の だいが、もう とけないなら おしえる */
  function look(n: number) {
    if (snap.phase !== "play" || snap.hist.length !== n || snap.dead) return;
    if (search(snap.board, 1).step(1500) !== "none") return;
    ring("chip", 0.12, [-5, -9], 0.08);
    set({ dead: true });
    tell("あれれ… ここからは できないみたい。［もどす］で もどろう");
  }
  /** くし j が できあがった（n 手目） */
  function complete(j: number, n: number) {
    const c = snap.board[j][0];
    const was = snap.plate;
    const order = snap.lv.order;
    ev++;
    set({ plate: [...was, c], pop: { n: ev, i: j } });
    ring("box", 0.3, [0, 4, 7, 12].map((x) => NOTE[c] + x), 0.07, 0.32);
    const combo = doneAt === n - 1;
    doneAt = n;
    if (order && !was.length) tell(c === order ? `わあ、${NAME[c]}！ ありがとう！` : `${NAME[order]}も まってるね！`, "guest");
    else if (order && c === order) tell(`${NAME[c]}、ありがとう！`, "guest");
    else tell(combo ? "れんぞく！ すごい！" : `${NAME[c]}の だんご、できあがり！`);
  }
  function clearNow() {
    const lv = snap.lv;
    const moves = snap.hist.length;
    const rec = getRec();
    const best = rec.best[lv.id];
    let [first, better, coin] = [false, false, false];
    if (lv.id === DAILY) {
      first = rec.daily !== lv.day;
      saveRec({ daily: lv.day });
    } else {
      first = !rec.cleared.includes(lv.id);
      better = !first && !!best && moves < best;
      coin = !rec.paid.includes(lv.id);
      saveRec({ cleared: first ? [...rec.cleared, lv.id] : rec.cleared, best: !best || moves < best ? { ...rec.best, [lv.id]: moves } : rec.best });
    }
    const plate = snap.plate;
    const order = !!lv.order && plate[0] === lv.order;
    const tune = plate.length >= 3 && plate.every((c, j) => !j || NOTE[c] > NOTE[plate[j - 1]]);
    const last = lv.id === LAST;
    owe.track = !tracked;
    tracked = true;
    owe.unlock = last;
    owe.coin = coin ? lv.id : 0;
    const biteC = order ? lv.order : plate[plate.length - 1];
    set({ phase: "clear", sel: -1, hint: null, mood: "happy", res: { stars: starsOf(moves, lv.par), moves, first, better, coin, order, tune, last } });
    tell(last ? "にじいろ だんご、かんせい！" : lv.hanami ? "はなみだんご、かんせい！" : "できあがり！ いただきまーす！");
    bus?.stop();
    bus = getSaved().sound ? makeBus() : null;
    const tunes = tune ? plate.map((c) => NOTE[c]) : last ? SCALE : [0, 4, 7, 12];
    ring("box", 0.3, tunes, 0.13, 0.4, bus);
    ring("bell", 0.26, [12, 16, 19], 0, 0.45 + tunes.length * 0.13, bus);
    const quick = calm();
    eatT = window.setTimeout(() => {
      set({ bite: snap.board.findIndex((s) => s[0] === biteC), mood: "eat" });
      tell(order ? "ちゅうもん どおり！ もぐもぐ…" : "もぐもぐ… おいしい！");
      ring("pop", 0.2, [7, 9, 7], 0.12, 0, bus);
    }, quick ? 0 : T.eat);
    showT = window.setTimeout(finishClear, quick ? 300 : T.show);
  }
  function finishClear() {
    window.clearTimeout(showT);
    if (snap.phase !== "clear") return;
    const r = snap.res;
    set({
      phase: "done", armed: false,
      live: r ? `できあがり！ ほし ${r.stars}。${nb(r.moves, "かい")}で できた。${r.first ? "はじめて できた！" : ""}${r.better ? "さいこう きろく！" : ""}${r.order ? "ちゅうもん どおり！" : ""}${r.coin ? "コイン +1。" : ""}` : snap.live,
    });
    payT = window.setTimeout(payOut, T.pay);
    armT = window.setTimeout(() => set({ armed: true }), T.arm);
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("dango");
    const n = owe.coin;
    if (n && !getRec().paid.includes(n)) {
      saveRec({ paid: [...getRec().paid, n] });
      addCoins(1);
    }
    if (owe.unlock) unlock("dango");
    owe.track = owe.unlock = false;
    owe.coin = 0;
  }
  function stopAll() {
    finishClear();
    payOut();
    [showT, payT, armT, eatT, autoT, deadT].forEach((t) => window.clearTimeout(t));
    bus?.stop();
    bus = null;
  }
  function open(id: number) {
    if (!ORDER.includes(id)) return;
    stopAll();
    doneAt = -9;
    snap = blank(id, snap);
    greet();
    guide();
  }
  function undo() {
    if (snap.phase !== "play" || !snap.ready) return;
    const h = snap.hist[snap.hist.length - 1];
    if (!h) return tell("これ いじょう もどせないよ");
    const [a, i, k] = h;
    const at = hooks?.measure(i, k) ?? [];
    const board = snap.board.slice();
    board[a] = board[a] + board[i].slice(board[i].length - k);
    board[i] = board[i].slice(0, board[i].length - k);
    ev++;
    window.clearTimeout(deadT);
    set({ board, hist: snap.hist.slice(0, -1), plate: snap.plate.filter((c) => board.some((s) => isDone(s) && s[0] === c)), sel: -1, hint: null, fly: { n: ev, to: a, k, at }, dead: false });
    doneAt = -9;
    ring("swish", 0.14, [0]);
    tell(`ひとつ もどしたよ（${nb(snap.hist.length, "かい")}）`);
    guide();
  }
  /** 遠く・白紙の 演出の あいだは、ぷるぷるを とめる（つぎに 押す・キー・ホイールで つづき） */
  const WAKE = ["pointerdown", "keydown", "wheel"] as const;
  const pause = () => snap.away !== (far || held) && set({ away: far || held });
  function wake() {
    held = false;
    for (const t of WAKE) window.removeEventListener(t, wake, { capture: true });
    pause();
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap,
    attach(h: Hooks) {
      hooks = h;
      window.addEventListener("pagehide", payOut);
      const off = on((e) => {
        if (e.type !== "play") return;
        bus?.stop();
        bus = null;
        finishClear();
        if (!held) for (const t of WAKE) window.addEventListener(t, wake, { capture: true, passive: true });
        held = true;
        pause();
      });
      return () => {
        stopAll();
        wake();
        off();
        hooks = null;
        window.removeEventListener("pagehide", payOut);
      };
    },
    /** 章が 近づいた：はじめは、できていない いちばん 前の もんだい（ぜんぶ できていたら きょうの だんご） */
    near() {
      if (snap.ready) return;
      snap = { ...snap, ready: true };
      const rec = getRec();
      open(LEVELS.find((l) => !rec.cleared.includes(l.n))?.n ?? DAILY);
    },
    seen(v: boolean) {
      far = !v;
      pause();
    },
    open,
    step: (d: number) => open(ORDER[(ORDER.indexOf(snap.lv.id) + d + ORDER.length) % ORDER.length]),
    /** つぎへ：20 もん目の つぎは きょうの だんご、その つぎは できていない いちばん 前 */
    next() {
      const rec = getRec();
      open(snap.lv.id === DAILY ? (LEVELS.find((l) => !rec.cleared.includes(l.n))?.n ?? 1) : ORDER[ORDER.indexOf(snap.lv.id) + 1]);
    },
    list: (v: boolean) => set({ list: v }),
    tap,
    drop() {
      if (live() && snap.sel >= 0) set({ sel: -1, live: "だんごを おろしたよ。" });
    },
    undo,
    reset() {
      if (snap.phase !== "play" || !snap.ready || !snap.hist.length) return;
      ring("swish", 0.16, [0, 7], 0.08);
      window.clearTimeout(deadT);
      set({ board: snap.lv.board, hist: [], plate: [], sel: -1, hint: null, fly: null, dead: false });
      doneAt = -9;
      if (snap.lv.order) tell(`はじめから！ ${NAME[snap.lv.order]}の だんご ください！`, "guest");
      else tell("はじめから！");
      guide();
    },
    hint() {
      if (!live()) return;
      const m = nextMove(snap.board);
      if (m === "none") {
        ring("chip", 0.12, [-5]);
        set({ dead: true });
        return tell("ここからは できないみたい。［もどす］で もどろう");
      }
      if (!m) return tell("うーん、むずかしい！ ［もどす］も ためしてね");
      ring("chip", 0.16, [7, 12], 0.07);
      set({ hint: m, sel: snap.sel === m[0] ? snap.sel : -1 });
      tell("やじるしの くしから、つぎの やじるしへ！", "me", `ヒント：くし ${m[0] + 1}の だんごを、くし ${m[1] + 1}へ。`);
    },
    /** しろに はなしかける（おまけ） */
    chat() {
      ring("pop", 0.2, [12, 16], 0.08);
      set({ chat: snap.chat + 1, mood: snap.phase === "play" ? "happy" : snap.mood });
      tell(CHAT[snap.chat % CHAT.length]);
    },
    guest() {
      const o = snap.lv.order;
      if (!o) return;
      ring("pop", 0.2, [NOTE[o] + 12]);
      tell(snap.plate.includes(o) ? "ありがとう！ おいしそう！" : `${NAME[o]}の だんご、たのしみ〜！`, "guest");
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          state: () => ({
            id: snap.lv.id, name: snap.lv.name, board: [...snap.board], moves: snap.hist.length, par: snap.lv.par, sel: snap.sel, phase: snap.phase, plate: [...snap.plate],
            order: snap.lv.order, hint: snap.hint, dead: snap.dead, say: snap.say, live: snap.live, ready: snap.ready, away: snap.away, res: snap.res, rec: getRec(), owe: { ...owe }, tracked,
          }),
          level: (n: number) => open(n),
          /** くし a から b へ（1 から 数える） */
          move(a: number, b: number) {
            if (snap.sel >= 0) set({ sel: -1 });
            tap(a - 1);
            tap(b - 1);
            return snap.hist.length;
          },
          hint() {
            const m = nextMove(snap.board);
            return isMove(m) ? [m[0] + 1, m[1] + 1] : m;
          },
          /** いまから さいごまで（ms ごとに 1 手。ヒントと おなじ 手） */
          solve(ms = 420) {
            return new Promise<string>((done) => {
              const go = () => {
                if (snap.phase !== "play") return done(snap.phase);
                const m = nextMove(snap.board);
                if (!isMove(m)) return done(String(m));
                if (snap.sel !== m[0]) {
                  if (snap.sel >= 0) set({ sel: -1 });
                  tap(m[0]);
                }
                autoT = window.setTimeout(() => {
                  tap(m[1]);
                  autoT = window.setTimeout(go, ms);
                }, ms / 2);
              };
              go();
            });
          },
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 絵 ───── */

type Rows = readonly string[];
const withFace = (f: Record<number, string>): Rows => SPRITES.shiro.map((r, i) => f[i] ?? r);
const HAPPY = withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." });
const EAT = withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....khhwwwwwwhhk..", 11: "...kkwwwwkkwwwwkk.", 12: "....kwwwkhhkwwwk.." });
/** おきゃくさん（バンダナが ちゅうもんの 色） */
const SHADE: Record<string, string> = { r: "r", o: "O", y: "y", g: "G", s: "s", b: "B", p: "p", h: "h" };
const guestRows = (c: string): Rows =>
  SPRITES.shiro.map((r, y) => [...r].map((ch, x) => (ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? c : ch === "l" && y === 5 ? (SHADE[c] ?? c) : ch)).join(""));
/** もどす・はじめから・ヒント の しるし（24 マスの 線） */
const ICON = {
  undo: "M9 6 4 11l5 5M4.5 11H15a5 5 0 0 1 0 10h-3",
  reset: "M5.6 8.2A8 8 0 1 1 4 13M4 4v5h5",
  hint: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z",
};
const ballLabel = (s: string) => [...s].map((c) => NAME[c]).join("・");
function skLabel(s: string, i: number) {
  if (!s) return `くし ${i + 1}：からっぽ`;
  if (isDone(s)) return `くし ${i + 1}：${NAME[s[0]]}の だんご、できあがり`;
  return `くし ${i + 1}：下から ${ballLabel(s)}（${nb(s.length, "こ")}）`;
}

/* ───── 画面 ───── */

export function SecretDango() {
  const rec = useRec();
  const today = useDay();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [cur, setCur] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  /** キーで あそんでいる（けっかの 札へ フォーカスを うつす） */
  const kb = useRef(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ballsOf = (i: number) => [...(trayRef.current?.querySelector(`[data-sk="${i}"]`)?.querySelectorAll<HTMLElement>(".hs-dg-ball") ?? [])];
    const detach = game.attach({
      measure: (i, k) =>
        ballsOf(i)
          .slice(-k)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top };
          }),
    });
    // 章が 近づいたら（手が あいたときに）くしを 出す・遠くへ はなれたら ぷるぷるを とめる
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : window.setTimeout(game.near, 60));
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              const v = es[es.length - 1].isIntersecting;
              game.seen(v);
              if (v) soon();
            },
            { rootMargin: "600px 0px" },
          );
    io?.observe(box);
    if (!io) game.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuDango = game.dev;
    return () => {
      io?.disconnect();
      if (DEV) delete wnd.__muchuDango;
      detach();
    };
  }, [game]);

  // だんごが とぶ（前の 場所から、山なりに。さいごに ぽよん）
  useLayoutEffect(() => {
    const f = g.fly;
    const sk = trayRef.current?.querySelector(`[data-sk="${f?.to}"]`);
    if (!f || !sk || calm()) return;
    [...sk.querySelectorAll<HTMLElement>(".hs-dg-ball")].slice(-f.k).forEach((el, j) => {
      const o = f.at[j];
      if (!o || typeof el.animate !== "function") return;
      const r = el.getBoundingClientRect();
      const [dx, dy] = [o.x - r.left, o.y - r.top];
      const up = Math.min(dy, 0) - 18 - Math.abs(dx) * 0.12;
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: `translate(${dx * 0.5}px, ${up}px)`, offset: 0.5 },
          { transform: "translate(0, 0) scale(1.14, 0.84)", offset: 0.86 },
          { transform: "none" },
        ],
        { duration: Math.min(560, 280 + Math.hypot(dx, dy) * 0.4), delay: (f.k - 1 - j) * 30, easing: "ease-in-out", fill: "backwards" },
      );
    });
  }, [g.fly]);

  // できあがり：くしが はねて、おさらへ 1 本 とんでいく
  useLayoutEffect(() => {
    const p = g.pop;
    const sk = trayRef.current?.querySelector<HTMLElement>(`[data-sk="${p?.i}"]`);
    const item = plateRef.current?.lastElementChild as HTMLElement | null | undefined;
    if (!p || !sk || calm() || typeof sk.animate !== "function") return;
    sk.animate([{ transform: "none" }, { transform: "translateY(-10px) scale(1.06)" }, { transform: "none" }], { duration: 420, delay: 300, easing: "ease-out" });
    if (!item) return;
    const [a, b] = [sk.getBoundingClientRect(), item.getBoundingClientRect()];
    const [dx, dy] = [a.left + a.width / 2 - (b.left + b.width / 2), a.top + a.height / 2 - (b.top + b.height / 2)];
    item.animate([{ transform: `translate(${dx}px, ${dy}px) scale(2.4)`, opacity: 0.2 }, { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 30}px) scale(1.6)`, opacity: 1, offset: 0.5 }, { transform: "none" }], {
      duration: 620,
      delay: 420,
      easing: "ease-in-out",
      fill: "backwards",
    });
  }, [g.pop]);

  // だめ：くしを ふるふる
  useEffect(() => {
    const sk = trayRef.current?.querySelector<HTMLElement>(`[data-sk="${g.no?.i}"]`);
    if (!g.no || !sk || calm() || typeof sk.animate !== "function") return;
    sk.animate([{ transform: "none" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 300 });
  }, [g.no]);

  // けっかの 札が 出たら、見える 所へ（キーボードで あそんでいた 人には［つぎへ］を えらんでおく）
  useEffect(() => {
    const el = resRef.current;
    if (g.phase !== "done" || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    if (kb.current) el.querySelector("button")?.focus({ preventScroll: true });
  }, [g.phase]);

  const lv = g.lv;
  const n = g.board.length;
  const moves = g.hist.length;
  const daily = lv.id === DAILY;
  const mine = daily ? 0 : starsFor(rec, lv.id);
  const total = LEVELS.reduce((s, l) => s + starsFor(rec, l.n), 0);
  const dayDone = !!today && rec.daily === today;
  const focusI = Math.min(cur, n - 1);
  const play = g.phase === "play" && g.ready;
  const stuck = play && (g.dead || isStuck(g.board));
  const orderOk = !!lv.order && g.plate[0] === lv.order;
  const r = g.res;
  /** やじるし：もつ くし（もっていない とき）→ もったら のせる くし */
  const lifted = !!g.hint && g.sel === g.hint[0];
  const hintFrom = g.hint && !lifted ? g.hint[0] : -1;
  const hintTo = g.hint && lifted ? g.hint[1] : -1;
  /** ボタン（キーで おしたら、あとで けっかの 札へ） */
  const act = (e: { detail: number }, f: (x: Game) => unknown) => {
    kb.current = e.detail === 0;
    primeAudio();
    f(game);
  };
  const focusSk = (i: number) => {
    setCur(i);
    trayRef.current?.querySelector<HTMLElement>(`[data-sk="${i}"]`)?.focus();
  };
  /** 矢印・Home・End で くしを えらぶ（2 だんの ときは 上下も） */
  const onSkKey = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const tray = trayRef.current;
    const cols = tray ? getComputedStyle(tray).gridTemplateColumns.split(" ").length : n;
    const to: Record<string, number> = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - cols, ArrowDown: i + cols, Home: 0, End: n - 1 };
    if (!(e.key in to)) return;
    e.preventDefault();
    const j = to[e.key];
    focusSk(e.key === "ArrowLeft" || e.key === "ArrowRight" ? (j + n) % n : Math.max(0, Math.min(n - 1, j)));
  };
  /** 箱の 中の キー：数字で くし・Esc で おろす・U で もどす・H で ヒント */
  const onBoxKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || g.list || !g.ready) return;
    const d = e.key.length === 1 ? "1234567890".indexOf(e.key) : -1;
    const k = e.key.toLowerCase();
    if (!(d >= 0 && d < n) && k !== "escape" && k !== "u" && k !== "h") return;
    e.preventDefault();
    kb.current = true;
    primeAudio();
    if (d >= 0) {
      game.tap(d);
      focusSk(d);
    } else if (k === "escape") game.drop();
    else if (k === "u") game.undo();
    else game.hint();
  };

  return (
    <section className="hm-sec hs-dg" aria-labelledby="hs-dg-h">
      <div className="hm-wrap">
        <h2 id="hs-dg-h" className="hm-h2 px-title">
          しろの<wbr />だんごや
        </h2>
        <p className="hm-lead">
          <span className="keep">{"おなじ 色の だんごを、"}</span>
          <span className="keep">{"1\u00a0本の くしに そろえよう。"}</span>
        </p>

        <div className={`hs-dg-game${g.away ? " is-away" : ""}`}>
          <div ref={boxRef} className="hs-dg-box" onKeyDown={onBoxKey}>
            <div className="hs-dg-hud">
              <button type="button" className="hs-dg-nav" aria-label="まえの もんだい" onClick={(e) => act(e, (x) => x.step(-1))}>
                <i aria-hidden="true" />
              </button>
              <button type="button" className="hs-dg-name" aria-expanded={g.list} onClick={(e) => act(e, (x) => x.list(!g.list))}>
                <b>
                  {daily ? (
                    <span className="keep">{`${lv.name}（${dayLabel(lv.day)}）`}</span>
                  ) : (
                    <>
                      <span className="keep">{`${lv.id}.`}</span> <span className="keep">{lv.name}</span>
                    </>
                  )}
                </b>
                <small>
                  <span aria-hidden="true">{`${daily ? (rec.daily === lv.day ? "できた！" : "未クリア") : mine ? stars(mine) : "未クリア"} ・ えらぶ ▾`}</span>
                  <span className="sr-only">{`${daily ? (rec.daily === lv.day ? "できた" : "未クリア") : mine ? `ほし ${mine}` : "未クリア"}。もんだいを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-dg-nav is-next" aria-label="つぎの もんだい" onClick={(e) => act(e, (x) => x.step(1))}>
                <i aria-hidden="true" />
              </button>
            </div>

            {g.list && (
              <div className="hs-dg-list" role="group" aria-label="もんだいを えらぶ">
                <p className="hs-dg-lh">{`あつめた ほし ★ ${total} / ${LEVELS.length * 3}`}</p>
                <div className="hs-dg-ids">
                  {ORDER.map((id) => {
                    const st = id === DAILY ? 0 : starsFor(rec, id);
                    const name = id === DAILY ? "きょうの だんご" : `${id} ${LEVELS[id - 1].name}`;
                    const what = id === DAILY ? (dayDone ? "できた" : "未クリア") : st ? `ほし ${st}` : "未クリア";
                    return (
                      <button key={id} type="button" className={id === DAILY ? "is-day" : undefined} aria-pressed={id === lv.id} aria-label={`${name}、${what}`} onClick={(e) => act(e, (x) => x.open(id))}>
                        <b>{id === DAILY ? "きょうの だんご" : id}</b>
                        <small aria-hidden="true">{id === DAILY ? (dayDone ? "できた" : "") : stars(st)}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              className={`hs-dg-stage is-${g.phase}${lv.hanami ? " is-hanami" : ""}${r?.last && g.phase !== "play" ? " is-party" : ""}`}
              hidden={g.list}
              role="group"
              aria-label={`だんごの だい。${daily ? lv.name : `もんだい ${lv.id}「${lv.name}」`}。くし ${nb(n, "本")}。`}
            >
              <div className="hs-dg-shop">
                <button type="button" className={`hs-dg-me is-${g.mood || "plain"}`} aria-label="しろに はなしかける" onClick={(e) => act(e, (x) => x.chat())}>
                  <Pixels rows={g.mood === "eat" ? EAT : g.mood === "happy" ? HAPPY : SPRITES.shiro} size={40} />
                </button>
                <p className={`hs-dg-say is-${g.who}`} aria-hidden="true">
                  {g.say}
                </p>
                {lv.order && (
                  <button
                    type="button"
                    className={`hs-dg-guest${orderOk ? " is-ok" : ""}`}
                    aria-label={`おきゃくさん（ちゅうもん：${NAME[lv.order]}の だんご）`}
                    onClick={(e) => act(e, (x) => x.guest())}
                  >
                    <Pixels rows={guestRows(lv.order)} size={40} />
                    <i className="hs-dg-want" data-c={lv.order} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div ref={plateRef} className="hs-dg-plate" role="img" aria-label={g.plate.length ? `おさら：${ballLabel(g.plate.join(""))}の だんご` : "おさら：からっぽ"}>
                {g.plate.map((c, j) => (
                  <i key={c} data-c={c} className={orderOk && !j ? "is-love" : undefined} style={{ "--k": j } as CSSProperties} />
                ))}
              </div>
              {g.ready ? (
                <div ref={trayRef} className={`hs-dg-tray${n >= 7 ? " is-many" : ""}`} style={{ "--n": n, "--half": Math.ceil(n / 2) } as CSSProperties} role="group" aria-label="くし" aria-describedby="hs-dg-keys">
                  {g.board.map((s, i) => {
                    const up = g.sel === i ? runOf(s) : 0;
                    const cls = `hs-dg-sk${isDone(s) ? " is-done" : ""}${hintFrom === i ? " is-from" : ""}${hintTo === i ? " is-to" : ""}${g.bite === i ? " is-bite" : ""}`;
                    return (
                      <button
                        key={`${lv.id}-${i}`}
                        type="button"
                        className={cls}
                        data-sk={i}
                        data-k={i + 1}
                        style={{ "--k": i } as CSSProperties}
                        tabIndex={i === focusI ? 0 : -1}
                        aria-pressed={g.sel === i}
                        aria-label={skLabel(s, i)}
                        onFocus={() => setCur(i)}
                        onKeyDown={onSkKey(i)}
                        onClick={(e) => act(e, (x) => x.tap(i))}
                      >
                        {[...s].map((c, j) => (
                          <i key={j} className={`hs-dg-ball${j >= s.length - up ? " is-up" : ""}`} data-c={c} style={j >= s.length - up ? ({ "--j": j } as CSSProperties) : undefined} />
                        ))}
                      </button>
                    );
                  })}
                </div>
              ) : (
                // v0.52.0：くしが 出る 前も、同じ 数の 見えない くしで 場所を とっておく（章が 近づいて くしが 出た とき、ページの 高さが かわらないように）
                <div className={`hs-dg-tray is-wait${n >= 7 ? " is-many" : ""}`} style={{ "--n": n, "--half": Math.ceil(n / 2) } as CSSProperties} aria-hidden="true">
                  {g.board.map((_, i) => (
                    <span key={i} className="hs-dg-sk" />
                  ))}
                </div>
              )}
              {r && g.phase === "done" && (
                <div ref={resRef} className="hs-dg-res" role="group" aria-labelledby="hs-dg-res-t" tabIndex={-1}>
                  <p id="hs-dg-res-t" className="hs-dg-res-t px-title">
                    {r.last ? "だんご名人！" : lv.hanami ? "はなみだんご！" : "できあがり！"}
                  </p>
                  <p className="hs-dg-big" role="img" aria-label={`ほし ${r.stars}`}>
                    {stars(r.stars)}
                  </p>
                  <p className="hs-dg-res-n">
                    <span className="keep">{`${nb(r.moves, "かい")}で できた`}</span>
                    {r.stars < 3 && <span className="keep">{`（★★★ は ${nb(lv.par, "かい")}）`}</span>}
                  </p>
                  <p className="hs-dg-tags">
                    {r.first && <em>はじめて できた！</em>}
                    {r.better && <em>さいこう きろく！</em>}
                    {r.order && <em>ちゅうもん どおり！</em>}
                    {r.tune && <em>♪ ドレミの じゅん！</em>}
                    {r.coin && <span className="keep">コイン +1</span>}
                    {r.last && <span className="keep">にじいろ だんご、かんせい！</span>}
                  </p>
                  <div className="hs-dg-res-b">
                    <button type="button" className="hm-btn hm-btn--main" aria-disabled={!g.armed || undefined} onClick={(e) => g.armed && act(e, (x) => x.next())}>
                      {daily ? "もんだいへ" : r.last ? "きょうの だんご" : "つぎへ"}
                    </button>
                    <button type="button" className="hm-btn" aria-disabled={!g.armed || undefined} onClick={(e) => g.armed && act(e, (x) => x.open(lv.id))}>
                      もういちど
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="hs-dg-bar" hidden={g.list || g.phase === "done"}>
              <span className="hs-dg-st" aria-hidden="true">
                {stars(starsOf(moves, lv.par))}
              </span>
              <b>{nb(moves, "かい")}</b>
              <small className="keep">{`めあて ${nb(lv.par, "かい")}`}</small>
            </div>
            <div className="hs-dg-tools" hidden={g.list || g.phase === "done"}>
              {(
                [
                  ["もどす", ICON.undo, (x: Game) => x.undo(), !play || !moves, stuck],
                  ["はじめから", ICON.reset, (x: Game) => x.reset(), !play || !moves, false],
                  ["ヒント", ICON.hint, (x: Game) => x.hint(), !play, false],
                ] as const
              ).map(([label, d, f, off, glow]) => (
                <button key={label} type="button" className={`hs-dg-tool${glow ? " is-glow" : ""}`} aria-disabled={off || undefined} onClick={(e) => !off && act(e, f)}>
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                    <path d={d} />
                  </svg>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="hs-dg-side">
            <p className="hs-dg-note">
              <span className="keep">くしを おすと、</span>
              <span className="keep">上の だんごが もちあがるよ。</span>
              <span className="keep">ほかの くしを おすと、</span>
              <span className="keep">そこへ のる。</span>
              <span className="keep">{"おなじ 色が 4\u00a0こ そろうと"}</span> <span className="keep">できあがり！</span>
            </p>
            <SoundSwitch />
            <p id="hs-dg-keys" className="hs-dg-keys">
              <span className="keep">キーボード：</span>
              <span className="keep">数字キーで くしを おす・</span>
              <span className="keep">矢印で えらぶ・</span>
              <span className="keep">Enter で もつ／のせる・</span>
              <span className="keep">Esc で おろす・</span>
              <span className="keep">U で もどす・</span>
              <span className="keep">H で ヒント</span>
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {g.live}
        </p>
      </div>
    </section>
  );
}
