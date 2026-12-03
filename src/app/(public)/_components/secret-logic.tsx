"use client";

/*
 * 白紙ロジック（ひみつのホーム）。v0.45.0（2026-12-03 ユーザー「15 周目も足す」）
 * 数字のヒントを見て 白紙のマスを ぬると、ドット絵が 出てくる。絵は 30 まい（かんたん 5 × 5 が 8・ふつう 8 × 8 が 10・むずかしい 10 × 10 が 12。
 * secret-logic-data.ts）。どれも あてずっぽうなしで とける
 * - はじめに出すのは 表紙だけ（図・［はじめる］・きょうの 1 まい・［一覧］）。一覧と盤は、ひらいたときに作る
 * - ぬり方：ペン（ぬる・バツ）を えらんで、マスを押す（もう一度 押すと きえる）。なぞると 1 列に つづけて（はじめに動いた向きに 固定。もどると へる）。
 *   はじめに さわったマスと 同じようすの マスだけ かわる（空きから なぞれば、×や ぬったマスは そのまま）。マウスの右ボタンは、もう 1 つのペン
 * - 数字が そろった行・列は、数字に ✓。［バツを 自動で］（はじめは入）なら、のこりの空きに うすい × が出る（見た目だけ。そろわなくなれば きえる）
 * - ［矢印で ぬる］：指では細かいときの ぬり方。矢印のボタンで カーソルを動かし、大きな［ぬる］［バツ］で ぬる（押したまま動かすと つづけて）。マスを押すと、そこへ カーソルが行く
 * - キーボード：矢印で動く・スペースか Enter で ぬる（押したまま矢印で つづけて）・X で ×・Backspace で けす・Ctrl（⌘）+ Z で もどす
 * - ［まちがいを しらべる］は 1 まいに MAX_CHECK 回まで（まちがいのマスが 少しのあいだ 赤く）。［ひとつ もどす］［はじめから］（もどせる）。時間は計らない
 * - とけたとき（マスが ぜんぶ合ったとき）：記録と コイン（addCoins。はじめての絵 1・2・3、その日の「きょうの 1 まい」なら さらに DAILY_COIN を 1 日 1 回）は すぐ。
 *   めくれ終わって REWARD_MS あと（とちゅうで つぎへ進む・離れるなら、そのとき）、きょうのおねがい track("logic")。
 *   ちがう絵が NEED まいに なっていたら、ひみつ「ロジックの達人」unlock("logic")
 * - 記録はその端末だけ（localStorage の muchu-logic。{ v: 1, done: とけた絵の id, daily: きょうの 1 まいを といた日, work: { id: とちゅうの盤 }, auto }）。
 *   とちゅうの盤は、はじめの 1 文字が しらべた回数、あとは 3 マスを 1 文字（27 進。空き 0・ぬった 1・× 2）。新しいものが うしろ。
 *   読めない・書けないブラウザでも遊べる
 * - 音（［音を出す］の人だけ）：ぬる・×・けす・そろった列（だんだん高く）・とけた
 * - 動かすのは、めくれるあいだと、まちがいの赤を けす setTimeout だけ。動きを減らす設定では、すぐ絵になる
 * - 確かめる用（手元の画面だけ）：window.__muchuLogic（open・near・solve・peek）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { colOf, colorAt, dailyOf, levelOf, LEVELS, metaOf, pathsOf, PUZZLES, puzzleOf, rowOf, runsOf, type Meta, type Puzzle } from "./secret-logic-data";
import { useDay } from "./secret-mission";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-logic.css";

/* ───── 押したとき・時計の中だけで呼ぶ道具（乱数・画面の設定・音） ───── */

const DEV = process.env.NODE_ENV !== "production";
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** キーボードで選んだか（:focus-visible を知らない古いブラウザでは false） */
const focusVisible = (el: Element) => {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
};
/** 音を鳴らす（［音を出す］の人だけ）。ns は高さ（ド＝0）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const MAX_CHECK = 3;
const DAILY_COIN = 3;
/** ひみつが見つかる まい数 */
const NEED = 10;

/* ───── 記録（localStorage の muchu-logic） ───── */

const KEY = "muchu-logic";
type Rec = { v: 1; done: readonly string[]; daily: string; work: Readonly<Record<string, string>>; auto: boolean };
const EMPTY: Rec = { v: 1, done: [], daily: "", work: {}, auto: true };
let rec: Rec | null = null;
const recSubs = new Set<() => void>();

const pack = (cells: readonly number[], used: number) => {
  let s = String(used);
  for (let i = 0; i < cells.length; i += 3) s += (cells[i] + 3 * (cells[i + 1] ?? 0) + 9 * (cells[i + 2] ?? 0)).toString(27);
  return s;
};
/** とちゅうの盤を読む（形がちがえば null） */
function unpack(s: unknown, n: number): { cells: number[]; used: number } | null {
  if (typeof s !== "string" || s.length !== 1 + Math.ceil((n * n) / 3) || !/^[0-3][0-9a-q]+$/.test(s)) return null;
  const cells: number[] = [];
  for (const ch of s.slice(1)) for (let k = 0, v = parseInt(ch, 27); k < 3 && cells.length < n * n; k++, v = Math.floor(v / 3)) cells.push(v % 3);
  return { cells, used: Number(s[0]) };
}
function loadRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Record<keyof Rec, unknown>> | null;
    if (!o || typeof o !== "object") return EMPTY;
    const done = Array.isArray(o.done) ? o.done : [];
    const work = o.work && typeof o.work === "object" ? Object.entries(o.work) : [];
    return {
      v: 1,
      done: PUZZLES.filter((p) => done.includes(p.id)).map((p) => p.id),
      daily: typeof o.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.daily) ? o.daily : "",
      work: Object.fromEntries(work.filter(([id, s]) => unpack(s, metaOf(id)?.n ?? 0))) as Record<string, string>,
      auto: o.auto !== false,
    };
  } catch {
    return EMPTY;
  }
}
const getRec = () => (rec ??= loadRec());
function saveRec(next: Rec) {
  rec = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    rec = loadRec();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => EMPTY);
/** とちゅうの盤を残す（まっしろで、しらべてもいなければ消す。さいごに さわった絵が いちばんうしろ） */
function saveWork(id: string, cells: readonly number[] | null, used = 0) {
  const r = getRec();
  const work = Object.fromEntries(Object.entries(r.work).filter(([k]) => k !== id));
  if (cells && (used || cells.some((v) => v))) work[id] = pack(cells, used);
  saveRec({ ...r, work });
}

/** とちゅうの盤（まっしろなら null） */
function workOf(r: Rec, m: Meta | undefined) {
  const w = m && unpack(r.work[m.id], m.n);
  return w?.cells.some((v) => v) ? w : null;
}

/* ───── 盤の見方 ───── */

/** マスのようす：0 空き・1 ぬった・2 ×・3 自動の×（見た目だけ） */
type Pen = 0 | 1 | 2;
type Plan = { from: readonly number[]; to: number };
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
/** そろった行・列と、マスごとの見え方 */
function look(p: Puzzle, cells: readonly number[], auto: boolean) {
  const on = cells.map((v) => v === 1);
  const r = p.rc.map((c, y) => same(runsOf(rowOf(on, p.n, y)), c));
  const c = p.cc.map((k, x) => same(runsOf(colOf(on, p.n, x)), k));
  return { r, c, kind: cells.map((v, i) => (!v && auto && (r[Math.floor(i / p.n)] || c[i % p.n]) ? 3 : v)) };
}
type Look = ReturnType<typeof look>;
/** そのマスに、そのペンで すること（from のマスだけを to に。ペン 0 は けす） */
function planOf(kind: number, pen: Pen): Plan | null {
  if (pen === 0) return kind === 1 || kind === 2 ? { from: [1, 2], to: 0 } : null;
  if (kind === pen) return { from: [pen], to: 0 };
  if (kind === 0) return { from: [0], to: pen };
  if (pen === 1) return { from: [2, 3], to: 1 };
  return kind === 1 ? { from: [1], to: 2 } : null;
}
const cellName = (i: number, n: number) => `${Math.floor(i / n) + 1}\u00a0行 ${(i % n) + 1}\u00a0列`;
const KINDS = ["空き", "ぬった", "バツ", "バツ（自動）"];
const sizeText = (n: number) => `${n}\u00a0×\u00a0${n}`;
const titleOf = (m: Meta) => `${levelOf(m.n).name} ${m.no}`;
/** つぎの、とけていない絵（id の あとから ひとまわり。なければ undefined） */
function nextOf(done: readonly string[], id = "") {
  const at = PUZZLES.findIndex((p) => p.id === id) + 1;
  return [...PUZZLES.slice(at), ...PUZZLES.slice(0, at)].find((p) => p.id !== id && !done.includes(p.id));
}
/** めくれる順（左上から ななめに 1 マスずつ）の、はじまる時刻 */
const FLIP: Record<number, number> = { 5: 34, 8: 18, 10: 13 };
const FLIP_MS = 420;
const delays = new Map<number, number[]>();
function delaysOf(n: number) {
  const hit = delays.get(n);
  if (hit) return hit;
  const out: number[] = [];
  Array.from({ length: n * n }, (_, i) => i)
    .sort((a, b) => Math.floor(a / n) + (a % n) - Math.floor(b / n) - (b % n) || a - b)
    .forEach((i, k) => (out[i] = k * FLIP[n]));
  delays.set(n, out);
  return out;
}

/* ───── ドット絵 ───── */

/** しろ（sprites.tsx の shiro。顔の 7 段だけ かえる。c は ほっぺ） */
const faceOf = (s: string) => [...SPRITES.shiro.slice(0, 6), ...s.split("/"), ...SPRITES.shiro.slice(13)];
const FACES = {
  base: SPRITES.shiro as readonly string[],
  smile: faceOf("kwk.kwwwwwwwwwwk../.k..kwwwwwwwwwwk../....kwwkwkwkwkwk../....kwckwwwkkwck../....kwwwwkwkwwwk../...kkwwwwwkwwwwkk./....kwwwwwwwwwwk.."),
  happy: faceOf("kwk.kwwwwwwwwwwk../.k..kwwwkwwkwwk../....kwwkwkwkwkwk../....kwcwwwwwwwck../....kwwwwkkkwwwk../..kkkwwwwkrkwwwkkk/....kwwwwwkwwwwk.."),
  think: faceOf("kwk.kwwwwwkwwkwk../.k..kwwwwwkwwkwk../....kwwwwwwwwwwk../....kwwwwcwwwwck../....kwwwwwwwkkwk../...kkwwwwwwkwwwkk./....kwwwwwwwwwwk.."),
};
type Face = keyof typeof FACES;
/** とけた絵 */
function Pic({ p }: { p: Puzzle }) {
  return (
    <svg className="hs-lg-pic" viewBox={`0 0 ${p.n} ${p.n}`} shapeRendering="crispEdges" style={{ background: p.bg }} aria-hidden="true">
      {pathsOf(p.n, (i) => (p.art[i] === "." ? "" : colorAt(p, i))).map((x) => (
        <path key={x.fill} fill={x.fill} d={x.d} />
      ))}
    </svg>
  );
}
/** とちゅうの絵（ぬったマスだけ） */
function Ink({ n, cells }: { n: number; cells: readonly number[] }) {
  return (
    <svg className="hs-lg-pic" viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#2b3260" d={pathsOf(n, (i) => (cells[i] === 1 ? "k" : ""))[0]?.d} />
    </svg>
  );
}
/** 表紙の図：3 × 3 の れい（数字のヒント → 絵。1 マスは 20） */
function Hero() {
  const plus = "M1 0h1v1h1v1h-1v1h-1v-1h-1v-1h1z";
  return (
    <div className="hs-lg-hero" aria-hidden="true">
      <svg viewBox="-24 -24 86 86">
        <g transform="scale(20)">
          <path fill="#ffffff" d="M0 0h3v3h-3z" />
          <path fill="#2b3260" d={plus} />
          <path className="ln" d="M0 0h3M0 1h3M0 2h3M0 3h3M0 0v3M1 0v3M2 0v3M3 0v3" />
        </g>
        {[1, 3, 1].flatMap((t, k) => [<text key={`c${k}`} x={k * 20 + 10} y={-6}>{t}</text>, <text key={`r${k}`} x={-11} y={k * 20 + 16}>{t}</text>])}
      </svg>
      <b>→</b>
      <svg viewBox="-24 -24 86 86">
        <g transform="scale(20)">
          <path fill="#ddf4e5" d="M0 0h3v3h-3z" />
          <path fill="#ee82b4" d={plus} />
          <path fill="#f7d03a" d="M1 1h1v1h-1z" />
          <path className="ln" d="M0 0h3v3h-3z" />
        </g>
      </svg>
    </div>
  );
}
/** マスの れい（v は 1 ぬる・2 ×・0 空き） */
function Ex({ clue, v }: { clue: string; v: string }) {
  return (
    <span className="hs-lg-ex" aria-hidden="true">
      <b>{clue}</b>
      {[...v].map((c, i) => (
        <i key={i} className={`hs-lg-m is-${c}`} />
      ))}
    </span>
  );
}

/* ───── 1 まいの ようす ───── */

/** play：といている・show：めくれている・done：できあがり */
type Phase = "none" | "play" | "show" | "done";
type Gain = { first: number; daily: number; total: number };
/** cur：カーソル・lit：なぞっている マス（-1 は なし）・run：なぞって かわった数・wrong：まちがいのマス・said：読み上げ・undo：もどせる数・gain：とけたときの ごほうび */
const START = {
  phase: "none" as Phase,
  id: PUZZLES[0].id,
  cells: [] as readonly number[],
  used: 0,
  undo: 0,
  cur: 0,
  lit: -1,
  run: 0,
  wrong: [] as readonly number[],
  face: "base" as Face,
  say: "",
  said: "",
  gain: null as Gain | null,
};
type Snap = typeof START;
const CHEER = ["いいね！", "そのちょうし！", "すごい！", "ばっちり！"];
const WIN = ["やったね！ おみごと！", "ぴったり！ すごいね！", "わあ、きれいな 絵だね！"];
/** とけた絵を見せてから、おねがいと ひみつを知らせるまで（ミリ秒） */
const REWARD_MS = 900;

function createGame() {
  let s: Snap = START;
  let past: (readonly (readonly [number, number])[])[] = [];
  let drag: { plan: Plan | null; kinds: readonly number[]; base: readonly number[]; at: number } | null = null;
  /** 押したまま動かしているあいだの ぬり方（キーボード・矢印のボタン） */
  let hold: Plan | null = null;
  let timer = 0;
  let wrongT = 0;
  let reward: (() => void) | null = null;
  const subs = new Set<() => void>();
  const set = (p: Partial<Snap>) => {
    // 同じ文が続いても、読み上げるように
    s = { ...s, ...p, ...(p.said && p.said === s.said ? { said: `${p.said}\u00a0` } : null) };
    for (const f of subs) f();
  };
  /** とけたあとの、おねがいと ひみつ（すぐ つぎへ進んでも・離れても、取り消さない） */
  const giveReward = () => {
    const f = reward;
    reward = null;
    f?.();
  };
  const clear = () => {
    window.clearTimeout(timer);
    window.clearTimeout(wrongT);
    drag = hold = null;
    giveReward();
  };
  const pz = () => puzzleOf(s.id);
  const kindsOf = () => look(pz(), s.cells, getRec().auto).kind;
  const show = (say: string, face: Face = "base", more: Partial<Snap> = {}) => set({ say, said: say, face, ...more });

  /** ぬるときの音（k は つづけて ぬった数） */
  const tick = (to: number, k: number) => {
    if (to === 1) ring("pop", 0.24, [SCALE[k % 8] + (k > 7 ? 12 : 0)]);
    else if (to === 2) ring("chip", 0.16, [-5]);
    else ring("pluck", 0.16, [-8]);
  };
  /** なぞっている所まで（base から 作り直すので、もどれば へる）。way は なぞる向き（0 は 1 マスだけ・1 よこ・2 たて） */
  function sweep(i: number, way: 0 | 1 | 2 = 0) {
    const d = drag;
    if (!d) return;
    const { n } = pz();
    const end = way === 1 ? d.at - (d.at % n) + (i % n) : way === 2 ? i - (i % n) + (d.at % n) : d.at;
    if (end === s.lit) return;
    const cells = [...d.base];
    let run = 0;
    for (let k = Math.min(d.at, end); k <= Math.max(d.at, end); k += way === 2 ? n : 1) {
      if (!d.plan?.from.includes(d.kinds[k])) continue;
      cells[k] = d.plan.to;
      run++;
    }
    if (d.plan && run > s.run) tick(d.plan.to, run - 1);
    set({ cells, run, lit: end, cur: end, wrong: [] });
  }
  /** 1 回の ぬりを 決める（もどせるように とっておく・記録・そろった列・とけたか） */
  function commit(base: readonly number[], told = "") {
    const p = pz();
    const { cells } = s;
    const diff = cells.flatMap((v, i) => (v === base[i] ? [] : [[i, base[i]] as const]));
    if (!diff.length) return;
    past.push(diff);
    if (cells.every((v, i) => (v === 1) === p.mask[i])) return finish();
    saveWork(s.id, cells, s.used);
    const a = look(p, base, false);
    const b = look(p, cells, false);
    const got = [...b.r.flatMap((ok, y) => (ok && !a.r[y] ? [`${y + 1}\u00a0行目`] : [])), ...b.c.flatMap((ok, x) => (ok && !a.c[x] ? [`${x + 1}\u00a0列目`] : []))];
    if (!got.length) return set({ undo: past.length, ...(told ? { said: told } : null) });
    const left = [...b.r, ...b.c].filter((ok) => !ok).length;
    const k = SCALE[(p.n * 2 - left) % 8];
    ring("box", 0.3, [k, k + 4, k + 7], 0.07, 0.05);
    set({ undo: past.length, face: "smile", say: left <= 3 ? "あと すこし！" : `${got[0]}が そろった！ ${pick(CHEER)}`, said: `${told}${told ? "。" : ""}${got.join("と、")}が そろった` });
  }
  /** とけた */
  function finish() {
    const p = pz();
    const r = getRec();
    const day = todayKey();
    const isNew = !r.done.includes(p.id);
    const first = isNew ? levelOf(p.n).coin : 0;
    const daily = dailyOf(day) === p.id && r.daily !== day ? DAILY_COIN : 0;
    const done = isNew ? [...r.done, p.id] : r.done;
    saveRec({ ...r, done, daily: daily ? day : r.daily });
    saveWork(p.id, null);
    if (first + daily) addCoins(first + daily);
    reward = () => {
      track("logic");
      if (getRec().done.length >= NEED) unlock("logic");
    };
    ring("box", 0.36, [0, 4, 7, 12], 0.09);
    ring("bell", 0.28, [12, 16, 19], 0, 0.42);
    if (first && done.length === PUZZLES.length) ring("chip", 0.22, SCALE.map((x) => x + 12), 0.08, 0.9);
    past = [];
    drag = hold = null;
    const end = () => {
      set({ phase: "done", face: "happy", say: pick(WIN), said: `とけました！ ${p.name} でした！${first + daily ? `コイン ${first + daily}\u00a0まい。` : ""}`, gain: { first, daily, total: done.length } });
      timer = window.setTimeout(giveReward, REWARD_MS);
    };
    set({ phase: "show", lit: -1, run: 0, undo: 0, wrong: [], face: "happy", say: "できた！ なにかな…？" });
    if (calm()) end();
    else timer = window.setTimeout(end, p.n * p.n * FLIP[p.n] + FLIP_MS);
  }
  /** カーソルのマスに ぬる */
  function one(plan: Plan) {
    const base = s.cells;
    const cells = [...base];
    cells[s.cur] = plan.to;
    tick(plan.to, 0);
    set({ cells, wrong: [] });
    commit(base, plan.to === 1 ? "ぬった" : plan.to === 2 ? "バツを つけた" : "けした");
  }

  return {
    get: () => s,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    /** ひらく（とけた絵は 絵を見せる。again なら もう一度 とく。とちゅうなら 続きから） */
    open(id: string, again = false) {
      clear();
      const p = puzzleOf(id);
      const r = getRec();
      const was = unpack(r.work[id], p.n);
      past = [];
      if (!was && !again && r.done.includes(id)) {
        set({ ...START, phase: "done", id, cells: p.mask.map(Number), face: "smile", say: `${p.name} だよ`, said: `${p.name}の 絵` });
        return;
      }
      const full = [...p.rc, ...p.cc].some((c) => c[0] === p.n);
      const say = was ? "おかえり！ 続きから どうぞ" : p.n === 5 && full ? "まずは「5」を ぜんぶ ぬろう！" : "大きい 数字を さがしてみよう！";
      set({ ...START, phase: "play", id, cells: was?.cells ?? Array<number>(p.n * p.n).fill(0), used: was?.used ?? 0, face: "smile", say, said: `${titleOf(p)}、${sizeText(p.n)}。${say}` });
    },
    close() {
      clear();
      set({ ...START, id: s.id });
    },
    /* 指・マウス */
    down(i: number, pen: Pen) {
      if (s.phase !== "play") return;
      hold = null;
      const kinds = kindsOf();
      drag = { plan: planOf(kinds[i], pen), kinds, base: s.cells, at: i };
      sweep(i);
    },
    move: sweep,
    up() {
      const d = drag;
      drag = null;
      if (!d) return;
      set({ lit: -1, run: 0 });
      commit(d.base);
    },
    cancel() {
      const d = drag;
      drag = null;
      if (d) set({ cells: d.base, lit: -1, run: 0 });
    },
    /* カーソル（キーボード・矢印のボタン） */
    cursor(i: number) {
      if (!drag && i !== s.cur) set({ cur: i });
    },
    /** 動かす（tell：どこへ動いたかを 読み上げる）。押したままなら ぬる */
    step(dx: number, dy: number, tell = false) {
      if (s.phase !== "play" || drag) return s.cur;
      const { n } = pz();
      const at = (v: number, k: number) => Math.min(n - 1, Math.max(0, v + k));
      const cur = at(Math.floor(s.cur / n), dy) * n + at(s.cur % n, dx);
      if (cur === s.cur) return cur;
      const kind = kindsOf()[cur];
      set({ cur, ...(tell ? { said: `${cellName(cur, n)}、${KINDS[kind]}` } : null) });
      if (hold?.from.includes(kind)) one(hold);
      return cur;
    },
    press(pen: Pen) {
      if (s.phase !== "play" || drag) return;
      hold = planOf(kindsOf()[s.cur], pen);
      if (hold) one(hold);
    },
    letGo() {
      hold = null;
    },
    undo() {
      if (s.phase !== "play" || drag) return;
      const diff = past.pop();
      if (!diff) return;
      const cells = [...s.cells];
      for (const [i, was] of diff) cells[i] = was;
      saveWork(s.id, cells, s.used);
      ring("swish", 0.24, [0]);
      show("ひとつ もどしたよ", "base", { cells, undo: past.length, wrong: [] });
    },
    reset() {
      if (s.phase !== "play" || drag) return;
      const base = s.cells;
      if (!base.some((v) => v)) return show("もう まっしろだよ");
      past.push(base.flatMap((v, i) => (v ? [[i, v] as const] : [])));
      const cells = base.map(() => 0);
      saveWork(s.id, cells, s.used);
      ring("swish", 0.34, [0]);
      show("まっしろに したよ （もどせるよ）", "base", { cells, undo: past.length, wrong: [] });
    },
    /** まちがいを しらべる */
    check() {
      if (s.phase !== "play" || drag) return;
      if (s.used >= MAX_CHECK) return show(`しらべるのは、 ${MAX_CHECK}\u00a0回まで だよ`);
      if (!s.cells.some((v) => v)) return show("なにか ぬってから、しらべてね");
      const { mask } = pz();
      const wrong = s.cells.flatMap((v, i) => ((v === 1 && !mask[i]) || (v === 2 && mask[i]) ? [i] : []));
      const used = s.used + 1;
      saveWork(s.id, s.cells, used);
      ring(wrong.length ? "pluck" : "bell", 0.28, wrong.length ? [-5, -8] : [7, 12], 0.12);
      show(wrong.length ? `まちがいが ${wrong.length}\u00a0マス。赤いところを 見てね` : "いまのところ、ぜんぶ あっているよ！", wrong.length ? "think" : "happy", { wrong, used });
      window.clearTimeout(wrongT);
      wrongT = window.setTimeout(() => set({ wrong: [] }), 3000);
    },
    flush: giveReward,
    destroy: clear,
    /** 確かめる用（手元の画面だけ。本番には入れない） */
    dev: DEV
      ? {
          peek: () => ({ ...s, cells: s.cells.join(""), past: past.length, rec: getRec(), mask: s.phase === "none" ? "" : pz().mask.map(Number).join(""), day: todayKey(), daily: dailyOf(todayKey()), reward: !!reward }),
          /** あと 1 マスを のこして ぬる（のこりのマスの番号を返す） */
          near() {
            const { mask } = pz();
            const last = mask.lastIndexOf(true);
            set({ cells: mask.map((on, i) => (on && i !== last ? 1 : 0)) });
            return last;
          },
          /** とけたことにする（はじめの k まい、または id の表。ごほうびは なし） */
          solve: (k: number | readonly string[]) => saveRec({ ...getRec(), done: PUZZLES.filter((p, i) => (typeof k === "number" ? i < k : k.includes(p.id))).map((p) => p.id) }),
        }
      : undefined,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面の部品 ───── */

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Home: [-9, 0], End: [9, 0] };

/** しろと、ひとこと */
function Hud({ face, say, title }: { face: Face; say: string; title?: string }) {
  return (
    <div className="hs-lg-hud">
      <span key={face} className={`hs-lg-face is-${face}`} aria-hidden="true">
        <Pixels rows={FACES[face]} size={44} />
      </span>
      <p className="hs-lg-say">
        {title && <small>{title}</small>}
        <span>{say}</span>
      </p>
    </div>
  );
}

/** 盤（ヒントと マス。Tab で入るのは 1 マスで、矢印キーで動く） */
function Board({ g, p, v, game, pen, pad }: { g: Snap; p: Puzzle; v: Look; game: Game; pen: 1 | 2; pad: boolean }) {
  const [kbd, setKbd] = useState(false);
  /** なぞっている指（x・y は いちばん左上のマス、z は マスの大きさ、sx・sy は 押した所、way は なぞる向き） */
  const grab = useRef<{ id: number; x: number; y: number; z: number; sx: number; sy: number; way: 0 | 1 | 2 } | null>(null);
  const { n } = p;
  const live = g.phase === "play";
  const lit = !live ? -1 : g.lit >= 0 ? g.lit : pad || kbd ? g.cur : -1;
  const [lr, lc] = lit < 0 ? [-1, -1] : [Math.floor(lit / n), lit % n];
  const lines = Array.from({ length: n }, (_, k) => k);
  const role = (x: string) => (live ? x : undefined);

  const at = (e: ReactPointerEvent, b: { x: number; y: number; z: number }) => {
    const k = (d: number) => Math.min(n - 1, Math.max(0, Math.floor(d / b.z)));
    return k(e.clientY - b.y) * n + k(e.clientX - b.x);
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const cell = (e.target as Element).closest("[data-i]");
    if (!live || !cell || !e.isPrimary || (e.button !== 0 && e.button !== 2)) return;
    const r = e.currentTarget.querySelector("[data-i]")?.getBoundingClientRect();
    if (!r?.width) return;
    primeAudio();
    setKbd(false);
    const b = { id: e.pointerId, x: r.left, y: r.top, z: r.width, sx: e.clientX, sy: e.clientY, way: 0 as const };
    grab.current = b;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* もう はなれた指 */
    }
    // ［矢印で ぬる］のときは、カーソルを動かすだけ
    if (pad) game.cursor(at(e, b));
    else game.down(at(e, b), e.button === 2 ? ((3 - pen) as Pen) : pen);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const b = grab.current;
    if (b?.id !== e.pointerId) return;
    if (pad) return game.cursor(at(e, b));
    // 半マス動いたら、そのときに多く動いた方へ 固定する
    const [dx, dy] = [Math.abs(e.clientX - b.sx), Math.abs(e.clientY - b.sy)];
    if (!b.way && Math.max(dx, dy) >= b.z / 2) b.way = dx >= dy ? 1 : 2;
    if (b.way) game.move(at(e, b), b.way);
  };
  const onEnd = (e: ReactPointerEvent<HTMLDivElement>, ok: boolean) => {
    if (grab.current?.id !== e.pointerId) return;
    grab.current = null;
    if (ok) game.up();
    else game.cancel();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!live || e.altKey || !(e.target as HTMLElement).dataset.i) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      game.undo();
      return;
    }
    const d = ARROWS[e.key];
    if (d) {
      e.preventDefault();
      setKbd(true);
      const i = game.step(d[0], d[1]);
      e.currentTarget.querySelector<HTMLElement>(`[data-i="${i}"]`)?.focus();
      return;
    }
    const to = e.code === "Space" || e.key === "Enter" ? 1 : e.code === "KeyX" || e.key.toLowerCase() === "x" ? 2 : e.key === "Backspace" || e.key === "Delete" ? 0 : -1;
    if (to < 0) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    game.press(to as Pen);
  };
  /** かんたん（5 × 5）の まっしろの盤では、ぜんぶ ぬれる行（なければ列）の数字を 光らせる */
  const blank = live && n === 5 && !g.cells.some((k) => k);
  const tr = blank ? p.rc.findIndex((c) => c[0] === n) : -1;
  const tc = blank && tr < 0 ? p.cc.findIndex((c) => c[0] === n) : -1;
  const clue = (c: readonly number[]) => (c.length ? c : [0]);
  const label = (name: string, c: readonly number[], ok: boolean) => (live ? `${name}の ヒント、${clue(c).join("、")}${ok ? "、そろった" : ""}` : undefined);

  return (
    <div className="hs-lg-bw">
      <div
        className={`hs-lg-board is-${g.phase}${pad ? " is-pad" : ""}`}
        style={{ "--n": n, "--cr": p.wr, "--cc": p.wc, "--zm": `${n === 5 ? 56 : n === 8 ? 44 : 36}px`, "--r": lr, "--c": lc } as CSSProperties}
        role={live ? "grid" : "img"}
        aria-label={live ? `${titleOf(p)}（${sizeText(n)}）の マス。矢印キーで 動いて、スペースで ぬる、X で バツ` : g.phase === "done" ? `${p.name}の 絵` : "絵に なるところ"}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={(e) => onEnd(e, true)}
        onPointerCancel={(e) => onEnd(e, false)}
        onLostPointerCapture={(e) => onEnd(e, true)}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          // 読み上げの「押す」など、指・マウスを使わない クリック
          const { i } = (e.target as HTMLElement).dataset;
          if (e.detail !== 0 || !live || !i) return;
          game.cursor(Number(i));
          primeAudio();
          game.press(pen);
          game.letGo();
        }}
        onKeyDown={onKey}
        onKeyUp={(e) => {
          if (!ARROWS[e.key]) game.letGo();
        }}
        onFocus={(e) => {
          const { i } = (e.target as HTMLElement).dataset;
          if (!i || !live) return;
          game.cursor(Number(i));
          if (focusVisible(e.target)) setKbd(true);
        }}
        onBlur={(e) => {
          if (e.currentTarget.contains(e.relatedTarget)) return;
          game.letGo();
          setKbd(false);
        }}
      >
        <div role={role("row")} className="hs-lg-r is-top">
          <span className="hs-lg-mini" aria-hidden="true">{live && <Ink n={n} cells={g.cells} />}</span>
          {lines.map((x) => (
            <div key={x} role={role("columnheader")} className={`hs-lg-ch${v.c[x] ? " is-ok" : ""}${x === lc ? " is-lit" : x === tc ? " is-tip" : ""}`} aria-label={label(`${x + 1}\u00a0列目`, p.cc[x], v.c[x])}>
              {clue(p.cc[x]).join("\n")}
            </div>
          ))}
        </div>
        {lines.map((y) => (
          <div key={y} role={role("row")} className="hs-lg-r">
            <div role={role("rowheader")} className={`hs-lg-rh${v.r[y] ? " is-ok" : ""}${y === lr ? " is-lit" : y === tr ? " is-tip" : ""}`} aria-label={label(`${y + 1}\u00a0行目`, p.rc[y], v.r[y])}>
              {clue(p.rc[y]).join(" ")}
            </div>
            {lines.map((x) => {
              const i = y * n + x;
              const k = v.kind[i];
              const ng = g.wrong.includes(i);
              return (
                <div
                  key={x}
                  role={role("gridcell")}
                  data-i={i}
                  tabIndex={live && i === g.cur ? 0 : -1}
                  className={`hs-lg-c is-${k}${ng ? " is-ng" : ""}${i === lit && g.lit < 0 ? " is-cur" : ""}`}
                  aria-label={live ? `${cellName(i, n)}、${KINDS[k]}${ng ? "、まちがい" : ""}` : undefined}
                  style={live ? undefined : ({ "--to": colorAt(p, i), "--d": `${delaysOf(n)[i]}ms` } as CSSProperties)}
                />
              );
            })}
          </div>
        ))}
        <i className="hs-lg-frame" aria-hidden="true" />
        {lit >= 0 && (
          <>
            <i className="hs-lg-band is-r" aria-hidden="true" />
            <i className="hs-lg-band is-c" aria-hidden="true" />
          </>
        )}
        {g.lit >= 0 && g.run > 1 && <b className="hs-lg-run" aria-hidden="true">{g.run}</b>}
      </div>
    </div>
  );
}

/** 矢印のボタン（押したままで、つづけて動く） */
function Arrow({ dir, label, onStep, children }: { dir: string; label: string; onStep: () => void; children: ReactNode }) {
  const bag = useRef({ t: 0 });
  useEffect(() => {
    const b = bag.current;
    return () => window.clearTimeout(b.t);
  }, []);
  const stop = () => window.clearTimeout(bag.current.t);
  const again = () => {
    onStep();
    bag.current.t = window.setTimeout(again, 120);
  };
  const start = () => {
    stop();
    onStep();
    bag.current.t = window.setTimeout(again, 400);
  };
  return (
    <button type="button" className={`hs-lg-ar is-${dir}`} aria-label={label} onPointerDown={(e) => e.button === 0 && start()} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop} onContextMenu={(e) => e.preventDefault()} onClick={(e) => e.detail === 0 && onStep()}>
      {children}
    </button>
  );
}

/** 下の道具：ペン（か 矢印）・もどす・しらべる・はじめから */
function Tools({ g, game, pen, onPen, pad, onPad, auto }: { g: Snap; game: Game; pen: 1 | 2; onPen: (p: 1 | 2) => void; pad: boolean; onPad: (on: boolean) => void; auto: boolean }) {
  const left = MAX_CHECK - g.used;
  const go = (dx: number, dy: number) => () => void game.step(dx, dy, true);
  const press = (k: 1 | 2) => {
    primeAudio();
    game.press(k);
  };
  const tap = (f: () => void) => () => {
    primeAudio();
    f();
  };
  return (
    <div className="hs-lg-tools">
      {pad ? (
        <div className="hs-lg-pad" role="group" aria-label="矢印で ぬる">
          <div className="hs-lg-ars">
            <Arrow dir="u" label="上へ" onStep={go(0, -1)}>↑</Arrow>
            <Arrow dir="l" label="左へ" onStep={go(-1, 0)}>←</Arrow>
            <Arrow dir="d" label="下へ" onStep={go(0, 1)}>↓</Arrow>
            <Arrow dir="r" label="右へ" onStep={go(1, 0)}>→</Arrow>
          </div>
          <div className="hs-lg-acts">
            {([1, 2] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`hs-lg-act is-${k}`}
                onPointerDown={(e) => e.button === 0 && press(k)}
                onPointerUp={() => game.letGo()}
                onPointerCancel={() => game.letGo()}
                onPointerLeave={() => game.letGo()}
                onContextMenu={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (e.detail !== 0) return;
                  press(k);
                  game.letGo();
                }}
              >
                <i className={`hs-lg-m is-${k}`} aria-hidden="true" />
                {k === 1 ? "ぬる" : "バツ"}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="hs-lg-pens" role="group" aria-label="ペン">
          {([1, 2] as const).map((k) => (
            <button key={k} type="button" className="hs-lg-pen" aria-pressed={pen === k} onClick={() => onPen(k)}>
              <i className={`hs-lg-m is-${k}`} aria-hidden="true" />
              {k === 1 ? "ぬる" : "バツ"}
            </button>
          ))}
        </div>
      )}
      <div className="hs-lg-bar">
        <button type="button" className="hs-lg-b" aria-disabled={!g.undo || undefined} onClick={tap(game.undo)}>
          <span><span className="keep">ひとつ</span> <span className="keep">もどす</span></span>
        </button>
        <button type="button" className="hs-lg-b" aria-disabled={left < 1 || undefined} onClick={tap(game.check)}>
          <span><span className="keep">まちがいを</span> <span className="keep">しらべる</span></span>
          <small>{`あと ${left}\u00a0回`}</small>
        </button>
        <button type="button" className="hs-lg-b" onClick={tap(game.reset)}>
          <span><span className="keep">はじめ</span><span className="keep">から</span></span>
        </button>
      </div>
      <div className="hs-lg-bar is-2">
        <button type="button" className="hs-lg-b is-sw" aria-pressed={auto} onClick={() => saveRec({ ...getRec(), auto: !auto })}>
          <span className="hs-lg-ck" aria-hidden="true">{auto ? "✓" : ""}</span>
          <span><span className="keep">バツを</span> <span className="keep">自動で</span></span>
        </button>
        <button type="button" className="hs-lg-b is-sw" aria-pressed={pad} onClick={() => onPad(!pad)}>
          <span className="hs-lg-ck" aria-hidden="true">{pad ? "✓" : ""}</span>
          <span><span className="keep">矢印で</span> <span className="keep">ぬる</span></span>
        </button>
      </div>
    </div>
  );
}

/** あそびかた（押すと ひらく。図と みじかい文） */
function How() {
  const [open, setOpen] = useState(false);
  return (
    <div className="hs-lg-how">
      <button type="button" className="hs-lg-b" aria-expanded={open} aria-controls="hs-lg-how" onClick={() => setOpen(!open)}>
        {open ? "あそびかたを とじる" : "あそびかた"}
      </button>
      {open && (
        <ul id="hs-lg-how">
          <li>
            <Ex clue="3" v="111" />
            <span><span className="keep">{"3 は、3\u00a0マス"}</span> <span className="keep">つづけて ぬる</span></span>
          </li>
          <li>
            <Ex clue="1 1" v="121" />
            <span><span className="keep">1 と 1 の あいだは、</span><span className="keep">かならず あける</span></span>
          </li>
          <li>
            <Ex clue="2" v="010" />
            <span><span className="keep">{"3\u00a0マスで 2 なら、"}</span><span className="keep">まん中は かならず ぬる</span></span>
          </li>
          <li>
            <Ex clue="0" v="222" />
            <span><span className="keep">ぬらない マスには、</span><span className="keep">バツの 印を つけておく</span></span>
          </li>
          <li className="is-wide">
            <span className="keep">左の 数字は よこの 行、</span><span className="keep">上の 数字は たての 列の ヒント。</span><span className="keep">マスは、押しても なぞっても ぬれるよ。</span>
          </li>
        </ul>
      )}
    </div>
  );
}

/** 一覧の 1 まい（とけたら 絵と名前・とちゅうなら ぬった形・ほかは 白紙と大きさ） */
function Item({ m, r, day, onOpen }: { m: Meta; r: Rec; day: string; onOpen: (id: string, byKey: boolean) => void }) {
  const ok = r.done.includes(m.id);
  const w = ok ? null : workOf(r, m);
  const [head, tail] = m.label.split("|");
  const today = !!day && dailyOf(day) === m.id;
  return (
    <li>
      <button type="button" className={ok ? "hs-lg-it is-ok" : "hs-lg-it"} aria-label={`${titleOf(m)}、${ok ? `${m.name}、とけた` : w ? "とちゅう" : "未取組"}${today ? "、きょうの 1 まい" : ""}`} onClick={(e) => onOpen(m.id, e.detail === 0)}>
        <span className="hs-lg-th" style={{ "--n": m.n } as CSSProperties}>{ok ? <Pic p={puzzleOf(m.id)} /> : w ? <Ink n={m.n} cells={w.cells} /> : null}</span>
        <span className="hs-lg-nm">{ok ? <>{head}{tail && <wbr />}{tail}</> : w ? "とちゅう" : sizeText(m.n)}</span>
        {today && <span className="hs-lg-today">きょう</span>}
      </button>
    </li>
  );
}

/** といた数と、ひみつの見つけ方 */
function Score({ r, found }: { r: Rec; found: boolean }) {
  return (
    <p className={found ? "hs-lg-note is-found" : "hs-lg-note"}>
      <span className="keep">{`といた 絵 ${r.done.length} / ${PUZZLES.length}。`}</span>
      <span className="keep">{found ? "ひみつ「ロジックの達人」、見つけました！" : `${NEED}\u00a0まい とくと、ひみつが 見つかるよ。`}</span>
    </p>
  );
}

type Nav = { r: Rec; day: string; found: boolean; onOpen: (id: string, byKey: boolean, again?: boolean) => void; onTo: (v: "home" | "list", byKey: boolean) => void };

/** 表紙 */
function Home({ r, day, found, onOpen, onTo }: Nav) {
  const n = r.done.length;
  const todays = day ? metaOf(dailyOf(day)) : undefined;
  const dayOk = !!day && r.daily === day;
  const worked = Object.keys(r.work).reverse().map(metaOf).find((m) => workOf(r, m));
  const first = worked ?? nextOf(r.done);
  return (
    <div className="hs-lg-home">
      <Hud face="smile" say={n === PUZZLES.length ? `${n}\u00a0まい、ぜんぶ とけた！ すごい！` : "数字の ぶんだけ、つづけて ぬろう！"} />
      <Hero />
      {first && (
        <button type="button" className="hm-btn hm-btn--main hs-lg-go" onClick={(e) => onOpen(first.id, e.detail === 0)}>
          <span>{worked ? "続きから" : n ? "つぎの 1 まい" : "はじめる"}</span>
          <small>{`${titleOf(first)}（${sizeText(first.n)}）`}</small>
        </button>
      )}
      {todays && (
        <button type="button" className="hs-lg-day" onClick={(e) => onOpen(todays.id, e.detail === 0, !dayOk)}>
          <span className="hs-lg-th" style={{ "--n": todays.n } as CSSProperties} aria-hidden="true">{dayOk && <Pic p={puzzleOf(todays.id)} />}</span>
          <span className="hs-lg-day-t">
            <b>きょうの 1 まい</b>
            <small>{dayOk ? `${todays.name}、とけた！ つぎは あした` : `${levelOf(todays.n).name} ${sizeText(todays.n)}・コイン +${DAILY_COIN}`}</small>
          </span>
        </button>
      )}
      <button type="button" className="hm-btn hs-lg-all" onClick={(e) => onTo("list", e.detail === 0)}>{`${PUZZLES.length}\u00a0まいの 一覧`}</button>
      <How />
      <Score r={r} found={found} />
    </div>
  );
}

/** 一覧（大きさごとに 3 つ） */
function List({ r, day, found, onOpen, onTo }: Nav) {
  return (
    <div className="hs-lg-list">
      <div className="hs-lg-top">
        <button type="button" className="hs-lg-b" onClick={(e) => onTo("home", e.detail === 0)}>とじる</button>
        <p className="hs-lg-lh" tabIndex={-1}>{`${PUZZLES.length}\u00a0まいの 一覧`}</p>
      </div>
      {LEVELS.map((l) => {
        const ms = PUZZLES.filter((p) => p.n === l.n);
        return (
          <div key={l.n} role="group" aria-labelledby={`hs-lg-g${l.n}`}>
            <p id={`hs-lg-g${l.n}`} className="hs-lg-gh">
              <b>{l.name}</b>
              <span>{sizeText(l.n)}</span>
              <span>{`といた ${ms.filter((p) => r.done.includes(p.id)).length} / ${ms.length}`}</span>
            </p>
            <ul className="hs-lg-ul">
              {ms.map((m) => <Item key={m.id} m={m} r={r} day={day} onOpen={onOpen} />)}
            </ul>
          </div>
        );
      })}
      <Score r={r} found={found} />
    </div>
  );
}

/** けっか（とけた絵の名前・コイン・つぎへ） */
function Result({ g, p, r, found, onOpen, onTo, ref }: Omit<Nav, "day"> & { g: Snap; p: Puzzle; ref: Ref<HTMLDivElement> }) {
  const { gain } = g;
  const next = nextOf(r.done, p.id);
  return (
    <div ref={ref} className="hs-lg-side hs-lg-res">
      <p className="hs-lg-res-h" tabIndex={-1}>
        <span className="keep">{p.name}</span> {gain && <span className="keep">でした！</span>}
      </p>
      {gain && (
        <p className="hs-lg-tags">
          {gain.first > 0 && <span className="is-gold">{`はじめて とけた！ コイン +${gain.first}`}</span>}
          {gain.daily > 0 && <span className="is-gold">{`きょうの 1 まい！ コイン +${gain.daily}`}</span>}
          {!gain.first && !gain.daily && <span>また とけた！</span>}
          {gain.first > 0 && gain.total === PUZZLES.length && <span className="is-rain">{`${PUZZLES.length}\u00a0まい、ぜんぶ とけた！`}</span>}
        </p>
      )}
      <div className="hs-lg-res-b">
        {next && (
          <button type="button" className="hm-btn hm-btn--main" onClick={(e) => onOpen(next.id, e.detail === 0)}>
            <span>つぎの 1 まい</span>
            <small>{`${titleOf(next)}（${sizeText(next.n)}）`}</small>
          </button>
        )}
        <button type="button" className="hm-btn" onClick={(e) => onTo("list", e.detail === 0)}>一覧へ</button>
        <button type="button" className="hm-btn" onClick={(e) => onOpen(p.id, e.detail === 0, true)}>もう一度 とく</button>
      </div>
      <Score r={r} found={found} />
      {gain && (
        <span className="hs-lg-conf" aria-hidden="true">
          {DYES.map((c, k) => <i key={c} style={{ background: c, animationDelay: `${((k * 5) % 8) * 0.1}s` }} />)}
        </span>
      )}
    </div>
  );
}

/* ───── 白紙ロジック ───── */

export function SecretLogic() {
  const r = useRec();
  const day = useDay();
  const found = !!useSaved().found.logic;
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [view, setView] = useState<"home" | "list" | "play">("home");
  const [pen, setPen] = useState<1 | 2>(1);
  const [pad, setPad] = useState(false);
  const matRef = useRef<HTMLDivElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const { phase, gain } = g;

  useEffect(() => {
    // ページを離れるとき、めくれている とちゅうなら、おねがいを 先に数える
    window.addEventListener("pagehide", game.flush);
    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV)
      wnd.__muchuLogic = {
        ...game.dev,
        open(id: string, again = false) {
          game.open(id, again);
          setView("play");
        },
      };
    return () => {
      window.removeEventListener("pagehide", game.flush);
      if (DEV) delete wnd.__muchuLogic;
      game.destroy();
    };
  }, [game]);

  // とけたら けっかが 見える所へ（盤を選んでいた人には、けっかを選んでおく）
  useEffect(() => {
    const el = resRef.current;
    if (phase !== "done" || !gain || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    if (matRef.current?.contains(document.activeElement)) el.querySelector<HTMLElement>(".hs-lg-res-h")?.focus({ preventScroll: true });
  }, [phase, gain]);

  /** 画面をかえたら、台の上が見えるように（キーボードで押した人には、はじめの所を選んでおく） */
  const settle = (byKey: boolean, sel: string) => {
    window.requestAnimationFrame(() => {
      const mat = matRef.current;
      if (!mat) return;
      const b = mat.getBoundingClientRect();
      if (b.top < 64 || b.bottom > window.innerHeight - 64) mat.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
      if (byKey) mat.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    });
  };
  const open = (id: string, byKey: boolean, again = false) => {
    primeAudio();
    game.open(id, again);
    setPen(1);
    setView("play");
    settle(byKey, '[role="gridcell"][tabindex="0"], .hs-lg-res-h');
  };
  /** ［矢印で ぬる］の入切（入れたら、盤の上から 矢印まで 見えるように） */
  const onPad = (on: boolean) => {
    setPad(on);
    if (!on) return;
    window.requestAnimationFrame(() => {
      const [board, arrows] = [".hs-lg-bw", ".hs-lg-pad"].map((x) => matRef.current?.querySelector(x));
      if (!board || !arrows) return;
      if (board.getBoundingClientRect().top < 64 || arrows.getBoundingClientRect().bottom > window.innerHeight - 64) board.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
    });
  };
  const to = (v: "home" | "list", byKey: boolean) => {
    game.close();
    setView(v);
    settle(byKey, v === "list" ? ".hs-lg-lh" : ".hs-lg-home button");
  };

  const p = view === "play" ? puzzleOf(g.id) : null;
  return (
    <section className="hm-sec hs-lg" aria-labelledby="hs-lg-h">
      <div className="hm-wrap">
        <h2 id="hs-lg-h" className="hm-h2 px-title">
          白紙ロジック
        </h2>
        <p className="hm-lead">
          <span className="keep">数字の ヒントを 見て、</span>
          <span className="keep">マスを ぬると、</span>
          <span className="keep">絵が 出てくるよ。</span>
        </p>
        <div ref={matRef} className={`hs-lg-mat is-${view}`}>
          {view === "home" && <Home r={r} day={day} found={found} onOpen={open} onTo={to} />}
          {view === "list" && <List r={r} day={day} found={found} onOpen={open} onTo={to} />}
          {p && (
            <div className="hs-lg-play">
              <div className="hs-lg-top">
                <button type="button" className="hs-lg-b" onClick={(e) => to("list", e.detail === 0)}>一覧へ</button>
                <Hud face={g.face} say={g.say} title={`${titleOf(p)}・${sizeText(p.n)}`} />
              </div>
              <Board g={g} p={p} v={look(p, g.cells, r.auto)} game={game} pen={pen} pad={pad} />
              {phase === "play" && (
                <div className="hs-lg-side">
                  <Tools g={g} game={game} pen={pen} onPen={setPen} pad={pad} onPad={onPad} auto={r.auto} />
                  <How />
                </div>
              )}
              {phase === "show" && <div className="hs-lg-side is-wait" />}
              {phase === "done" && <Result ref={resRef} g={g} p={p} r={r} found={found} onOpen={open} onTo={to} />}
            </div>
          )}
        </div>
        <div className="hs-lg-foot">
          <p className="hs-lg-keys">
            <span className="keep">キーボードでも あそべます</span>
            <span className="keep">（矢印で 動かして、スペースで ぬる、X で バツ、Backspace で けす。</span>
            <span className="keep">マウスは、右ボタンで もう 1 つのペン）</span>
          </p>
          <SoundSwitch />
        </div>
        <p className="sr-only" aria-live="polite">{g.said}</p>
      </div>
    </section>
  );
}
