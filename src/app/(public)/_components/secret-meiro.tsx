"use client";

/*
 * 白紙めいろ（ひみつのホーム）。v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
 * 白い紙に えんぴつで かいた めいろで、しろを 家（入口）から 旗（出口）まで つれていく。めいろの 決まりは secret-meiro-gen.ts
 * - 大きさ：ちいさい 7 × 7・ふつう 11 × 11・おおきい 15 × 15・きょうの めいろ（日づけから。だれでも同じ。11 か 13）。つぎの めいろは 毎回ちがう。
 *   えらびなおしても、とちゅうの めいろは この画面のあいだ のこる（時計は とまる）
 * - うごかし方：めいろを なぞる（14px で 1 マス）・十字のボタン・矢印キーか W A S D（めいろか 十字を えらんでいるとき）。
 *   おしたまま（指を つけたまま）なら 歩きつづけ、曲がり角に ついていき、おしている向きに 行けない わかれ道・いきどまり・出口で とまる。
 *   マスを おすと、まっすぐか わかれ道の ない みちなら そこまで 歩く
 * - しずく 8 つ：ひろうと その色の音（ド〜高いド）が鳴り、しろの バンダナが その色に（8 つ ぜんぶで にじいろ）。歩いた あとの線は、
 *   そのとき 持っていた色（ひろう前は うすい えんぴつ）＝同じ白から、それぞれの色へ
 * - ［ヒント］：いまの所から 出口までの みちを 2 秒だけ（1 つの めいろで 3 回まで）。時計は、はじめて うごかしたときから
 * - ゴール：紙ふぶき・タイム・歩いた マス・しずく・［つぎの めいろ］［もういちど］。記録と コイン（addCoins。その日の「きょうの めいろ」を
 *   はじめて ゴール +3、ほかは +1 を 1 日 5 回まで）は すぐ。けっかが出て 0.8 秒後（それより早く つぎへ・離れるなら、そのとき）に
 *   きょうのおねがい track("meiro")、おおきい めいろなら ひみつ unlock("meiro")
 * - 記録は その端末だけ（localStorage の muchu-meiro。{ v: 1, done: { easy, normal, big: ゴールした回数, dailyDay: きょうの めいろを ゴールした日 },
 *   best: { easy, normal, big, daily: いちばん はやい ミリ秒（daily は dailyDay の日の） }, coinDay, coinN: その日に +1 を わたした回数 }）。読めない・書けないブラウザでも遊べる
 * - コマを回すのは、しろが うごく・しずくの光・ヒント・紙ふぶきの あいだだけ。ほかのタブ・白紙の演出・めいろが かくれたら 時計を止める（うごかすと つづき）。
 *   はじめは めいろも作らない（章が近づいたら 作って 1 まい描く）。めいろの線は、めいろごとに 1 まい 下絵にしておく
 * - 確かめる用（手元の画面だけ）：window.__muchuMeiro（peek・maze・mode・seed・go・solve・to・xy・near・bench）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { mixHex } from "./opening/util";
import { useDay } from "./secret-day";
import { canGo, dailyOf, dirTo, makeMaze, pathOf, rng, stepOf, turn, waysOf, type Dir, type Maze } from "./secret-meiro-gen";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-meiro.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));

const NAVY = "#1f2547";
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;
const SOL = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const DIR = ["上", "右", "下", "左"] as const;
/** しずくを ぜんぶ（8 つの ビット） */
const ALL = 255;
const count8 = (b: number) => SCALE.filter((_, i) => b & (1 << i)).length;
/** 0:07 ／ 1 分 23.4 秒 */
const mmss = (ms: number, s = Math.min(5999, Math.floor(ms / 1000))) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const timeText = (ms: number) => {
  const d = Math.min(59_999, Math.floor(ms / 100));
  return `${d >= 600 ? `${nb(Math.floor(d / 600), "分")}\u00a0` : ""}${Math.floor((d % 600) / 10)}.${d % 10}\u00a0秒`;
};

type Mode = "easy" | "normal" | "big" | "daily";
const MODES: readonly { id: Mode; name: string; n: number }[] = [{ id: "easy", name: "ちいさい", n: 7 }, { id: "normal", name: "ふつう", n: 11 }, { id: "big", name: "おおきい", n: 15 }, { id: "daily", name: "きょうの めいろ", n: 0 }];
/** ヒントの回数・見せる長さ・1 日の +1 コイン・きょうの めいろの コイン */
const [HINTS, HINT_MS, COIN_MAX, DAILY_COIN] = [3, 2000, 5, 3];
/** ミリ秒：ぴょんと 1 マス・歩きつづける 1 マス・おして 歩きだすまで・けっかの札まで・おねがいまで・札のボタンを押せるまで */
const T = { hop: 115, step: 140, hold: 230, show: 650, pay: 800, arm: 500 };

/* ───── その端末だけの記録（localStorage の muchu-meiro） ───── */

const KEY = "muchu-meiro";
type Times = { easy: number; normal: number; big: number; daily: number };
type Rec = { v: 1; done: { easy: number; normal: number; big: number; dailyDay: string }; best: Times; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, done: { easy: 0, normal: 0, big: 0, dailyDay: "" }, best: { easy: 0, normal: 0, big: 0, daily: 0 }, coinDay: "", coinN: 0 };
const num = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x < 1e7 ? x : 0);
const dayOf = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
const objOf = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = objOf(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
    const [d, b] = [objOf(o.done), objOf(o.best)];
    return { v: 1, done: { easy: num(d.easy), normal: num(d.normal), big: num(d.big), dailyDay: dayOf(d.dailyDay) }, best: { easy: num(b.easy), normal: num(b.normal), big: num(b.big), daily: num(b.daily) }, coinDay: dayOf(o.coinDay), coinN: Math.min(COIN_MAX, num(o.coinN)) };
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
    /* 残せないブラウザでも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── ドット絵（しろ・家・旗・しずく・時計・矢印） ───── */

type Rows = readonly string[];
const FACE: Record<number, string> = { 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwcwwwwwwcwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." };
const HAPPY: Rows = SPRITES.shiro.map((r, i) => FACE[i] ?? r);
const HOUSE: Rows = [".....kk.....", "....krrk....", "...krrrrk...", "..krrrrrrk..", ".krrrrrrrrk.", "kkkkkkkkkkkk", ".kwwwwwwwwk.", ".kwsswwttwk.", ".kwsswwttwk.", ".kwwwwwttwk.", ".kkkkkkkkkk."];
const FLAG: Rows = ["kkkkkkkkkkk", "kkrrrrrrrrk", "kkooooooook", "kkyyyyyyyyk", "kkggggggggk", "kkssssssssk", "kkbbbbbbbbk", "kkppppppppk", "kkhhhhhhhhk", "kkkkkkkkkkk", "kk.........", "kk.........", "kk.........", "kkkk......."];
const DROP: Rows = ["...k...", "..kck..", "..kck..", ".kccck.", "kcwccck", "kcwccck", "kccccck", ".kccck.", "..kkk.."];
const CLOCK: Rows = ["....kkkkk....", "..kkwwwwwkk..", ".kwwwwkwwwwk.", ".kwwwwkwwwwk.", "kwwwwwkwwwwwk", "kwwwwwkwwwwwk", "kwwwwwkkkkwwk", "kwwwwwwwwwwwk", "kwwwwwwwwwwwk", ".kwwwwwwwwwk.", ".kwwwwwwwwwk.", "..kkwwwwwkk..", "....kkkkk...."];
const ARROW: Rows = ["....c....", "...ccc...", "..ccccc..", ".ccccccc.", "ccccccccc", "...ccc...", "...ccc...", "...ccc...", "...ccc..."];
const PAL: Record<string, string> = { k: NAVY, w: "#ffffff", l: "#c9d3e6", c: "#f7a9c9", s: "#7fd0f5", t: "#c99a52", r: DYES[0], o: DYES[1], y: DYES[2], g: DYES[3], b: DYES[5], p: DYES[6], h: DYES[7] };
const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, w), height: Math.max(1, h) });
/** ドット絵を 1 マス 1 ピクセルの canvas に（col で 色を かえられる） */
function bake(rows: Rows, col: (ch: string, x: number, y: number) => string | undefined = (ch) => PAL[ch]) {
  const el = canvasOf(rows[0].length, rows.length);
  const g = el.getContext("2d");
  for (let i = 0; g && i < el.width * el.height; i++) {
    const [x, y] = [i % el.width, Math.floor(i / el.width)];
    const f = rows[y][x] === "." ? undefined : col(rows[y][x], x, y);
    if (!f) continue;
    g.fillStyle = f;
    g.fillRect(x, y, 1, 1);
  }
  return el;
}

/* ───── 遊びの中身（canvas に描く） ───── */

type Src = "key" | "pad" | "touch";
type How = "keep" | "again" | "next";
type Result = { mode: Mode; ms: number; steps: number; got: number; hints: number; better: boolean; first: boolean; coins: number };
/** 1 つの めいろの ようす（at しろの マス・last さいごに 歩いた向き・got ひろった しずく（ビット）・color さいごに ひろった色・ms 時計・since 時計が うごきだした時刻） */
type Run = { mode: Mode; m: Maze; day: string; at: number; last: Dir | -1; steps: number; got: number; color: number; trail: { a: number; b: number; k: number }[]; hints: number; ms: number; since: number; started: boolean; result: Result | null };
type Phase = "ready" | "play" | "held" | "done";
/** low：入口が 下の段（「なぞると うごくよ」を 上に出して、しろに かぶらないように） */
type Ui = { mode: Mode; n: number; phase: Phase; sec: number; got: number; hints: number; result: Result | null; armed: boolean; where: string; ready: boolean; low: boolean };
const UI0: Ui = { mode: "easy", n: 7, phase: "ready", sec: 0, got: 0, hints: 0, result: null, armed: false, where: "", ready: false, low: false };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Game = ReturnType<typeof createGame>;
type Bit = { x: number; y: number; vx: number; vy: number; r: number; vr: number; c: string; t: number };
type Why = "stop" | "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、時計を とめました。", away: "めいろが 見えなくなったので、時計を とめました。", show: "白紙の演出が はじまったので、時計を とめました。" };
const phaseOf = (r: Run): Phase => (r.result ? "done" : !r.started ? "ready" : r.since ? "play" : "held");
const elapsed = (r: Run, now = clock()) => r.ms + (r.since ? now - r.since : 0);
const waysText = (m: Maze, c: number) => waysOf(m, c).map((d) => DIR[d]).join("・");
const whereOf = (r: Run, n = r.m.n) =>
  `${MODES.find((x) => x.id === r.mode)?.name}（${n} × ${n}）。しろは 上から ${nb(Math.floor(r.at / n) + 1, "だん目")}、左から ${nb((r.at % n) + 1, "れつ目")}。いける ほう：${waysText(r.m, r.at)}。出口の 旗は ${r.m.exit % n ? "右" : "左"}${r.m.exit >= n ? "下" : "上"}。しずく ${count8(r.got)} / 8。`;
/** 出口までの みちを ことばで（右へ 3、下へ 2…） */
function routeText(m: Maze, p: readonly number[]) {
  const segs: [Dir, number][] = [];
  for (let i = 1; i < p.length; i++) {
    const [d, l] = [dirTo(m, p[i - 1], p[i]) as Dir, segs[segs.length - 1]];
    if (l?.[0] === d) l[1]++;
    else segs.push([d, 1]);
  }
  return `${segs.slice(0, 6).map(([d, k]) => `${DIR[d]}へ ${k}`).join("、")}${segs.length > 6 ? "…" : ""}（出口まで ${nb(p.length - 1, "マス")}）`;
}
const resultText = (r: Result, best: number) =>
  `ゴール！ タイム ${timeText(r.ms)}。${nb(r.steps, "マス")} 歩いた。しずく ${r.got} / 8。${r.better ? "ベスト こうしん！" : r.first ? "はじめての ゴール！" : best ? `ベストは ${timeText(best)}。` : ""}${r.coins ? `コイン +${r.coins}。` : ""}`;

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const [cache, runs, owe] = [new Map<string, HTMLCanvasElement>(), new Map<Mode, Run>(), { track: false, unlock: false }];
  let c: CanvasRenderingContext2D | null = null;
  let [font, gone, seen, bgKey] = ["sans-serif", false, true, ""];
  /** canvas の大きさ・1 マス・めいろの左上（どれも ピクセル） */
  let [Wd, S, ox] = [0, 1, 0];
  let bg: HTMLCanvasElement | null = null;
  let run: Run | null = null;
  let held: { dir: Dir; src: Src } | null = null;
  /** 歩きつづけている・つぎに うごく時刻・ぴょんの途中に おされた向き・マスを おして 歩く みち */
  let [auto, nextAt, want, route] = [false, 0, -1 as Dir | -1, [] as number[]];
  let hop: { a: number; b: number; d: Dir; t: number } | null = null;
  let [bump, hint, fx, bits] = [{ t: -1e9, d: 0 as Dir }, { t: -1e9, path: [] as number[] }, [] as { t: number; cell: number; k: number }[], [] as Bit[]];
  let [raf, last, happyTill, tickT, showT, payT, armT] = [0, 0, 0, 0, 0, 0, 0];

  const sprite = (key: string, make: () => HTMLCanvasElement) => cache.get(key) ?? (cache.set(key, make()).get(key) as HTMLCanvasElement);
  /** しろ（バンダナを col の色に。8 は にじいろ・−1 は白） */
  const shiroImg = (happy: boolean, col: number) =>
    sprite(`s${happy}${col}`, () => {
      const band = (x: number) => (col < 0 ? "#ffffff" : DYES[col < 8 ? col : Math.max(0, Math.min(7, Math.floor(((x - 2) * 8) / 13)))]);
      return bake(happy ? HAPPY : SPRITES.shiro, (ch, x, y) =>
        ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? band(x) : ch === "l" && y === 5 ? (col < 0 ? "#c9d3e6" : mixHex(band(x), NAVY, 0.3)) : PAL[ch],
      );
    });
  const dropImg = (k: number) => sprite(`d${k}`, () => bake(DROP, (ch) => (ch === "c" ? DYES[k] : PAL[ch])));

  /* ── 描く ── */

  const cx = (cell: number) => ox + ((cell % (run?.m.n ?? 1)) + 0.5) * S;
  const cy = (cell: number) => ox + (Math.floor(cell / (run?.m.n ?? 1)) + 0.5) * S;
  /** ドット絵を (x, y) を まん中に、高さ h で */
  const put = (g: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, h: number, w = (img.width * h) / img.height) => g.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h));
  /** えんぴつの線（点を なめらかに つなぐ） */
  function pencil(g: CanvasRenderingContext2D, pts: readonly (readonly [number, number])[]) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    g.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    g.stroke();
  }
  /** 下絵：紙・めいろの線（つづく かべは 1 本に。少し ゆらして 2 回 なぞる）・出口の矢印・家・旗 */
  function paintBg(m: Maze) {
    const el = canvasOf(Wd, Wd);
    const g = el.getContext("2d");
    if (!g) return el;
    const [n, R] = [m.n, rng(m.seed ^ 0x9e3779b9)];
    g.fillStyle = mqDark.matches ? "#eeede7" : "#fbfaf6";
    g.fillRect(0, 0, Wd, Wd);
    // 紙の ざらつき
    for (let i = 0; i < (Wd * Wd) / 700; i++) {
      g.fillStyle = `rgba(31,37,71,${(0.025 + R() * 0.045).toFixed(3)})`;
      g.fillRect(Math.floor(R() * Wd), Math.floor(R() * Wd), 1, 1);
    }
    // かべ：o=0 よこ（y=L の線）・o=1 たて（x=L の線）の i マス目。外がわは 出口だけ あける
    const wall = (o: number, L: number, i: number) =>
      o === 0 ? L === 0 || L === n || !(m.open[(L - 1) * n + i] & 4) : L === 0 || L === n ? !((L ? m.out === 1 : m.out === 3) && m.exit === i * n + (L ? n - 1 : 0)) : !(m.open[i * n + L - 1] & 2);
    Object.assign(g, { lineCap: "round", lineJoin: "round" });
    for (let o = 0; o < 2; o++)
      for (let L = 0; L <= n; L++)
        for (let i = 0, j = 0; i < n; i = ++j) {
          if (!wall(o, L, i)) continue;
          while (j + 1 < n && wall(o, L, j + 1)) j++;
          const r = rng(m.seed * 31 + o * 7919 + L * 104729 + i * 131);
          const [a, b] = [i - 0.07 + r() * 0.09, j + 1.07 - r() * 0.09];
          const k = Math.max(2, Math.ceil((b - a) * 1.4) + 1);
          for (const [w, al, sh] of [[0.075, 0.88, 0], [0.045, 0.3, 0.5 * Math.max(1, S / 30)]] as const) {
            Object.assign(g, { strokeStyle: `rgba(43,48,72,${al})`, lineWidth: Math.max(1.3, S * w) });
            pencil(g, Array.from({ length: k }, (_, q) => [a + ((b - a) * q) / (k - 1), L + (r() - 0.5) * 0.07]).map(([t, v]) => (o === 0 ? [ox + t * S + sh, ox + v * S + sh] : [ox + v * S + sh, ox + t * S + sh]) as [number, number]));
          }
        }
    // 出口の そとに 矢印
    const [ex, ey, dx] = [m.out === 1 ? ox + n * S + S * 0.08 : ox - S * 0.08, cy(m.exit), m.out === 1 ? S : -S];
    Object.assign(g, { strokeStyle: "rgba(43,48,72,0.8)", lineWidth: Math.max(1.2, S * 0.06), imageSmoothingEnabled: false });
    pencil(g, [[ex, ey], [ex + dx * 0.42, ey + S * 0.02]]);
    pencil(g, [[ex + dx * 0.26, ey - S * 0.14], [ex + dx * 0.43, ey + S * 0.01], [ex + dx * 0.25, ey + S * 0.17]]);
    put(g, sprite("house", () => bake(HOUSE)), cx(m.start), cy(m.start), S * 0.7);
    put(g, sprite("flag", () => bake(FLAG)), cx(m.exit) + S * 0.08, cy(m.exit), S * 0.78);
    return el;
  }

  function draw(now = clock()) {
    if (!c || !Wd || !run) return;
    const { m } = run;
    const key = `${m.seed}/${m.n}/${Wd}/${mqDark.matches}`;
    if (!bg || bgKey !== key) {
      [S, bgKey] = [Math.floor(Wd / (m.n + 1.3)), key];
      ox = Math.floor((Wd - m.n * S) / 2);
      bg = paintBg(m);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    Object.assign(c, { globalAlpha: 1, imageSmoothingEnabled: false, lineCap: "round", lineJoin: "round" });
    c.drawImage(bg, 0, 0);
    // しろの いる所（ぴょんの とちゅう）
    const p = hop && !calm() ? Math.min(1, (now - hop.t) / T.hop) : 1;
    const [hx, hy] = hop && p < 1 ? [cx(hop.a) + (cx(hop.b) - cx(hop.a)) * p, cy(hop.a) + (cy(hop.b) - cy(hop.a)) * p] : [cx(run.at), cy(run.at)];
    // 歩いた あと（色ごとに 1 本。ひろう前は うすい えんぴつの 点線、8 色 ぜんぶの あとは にじいろ）
    const tr = run.trail;
    for (let i = 0, j = 1; i < tr.length; i = j++) {
      const k = tr[i].k;
      while (j < tr.length && tr[j].k === k && k < 8 && tr[j].a === tr[j - 1].b) j++;
      c.beginPath();
      c.moveTo(cx(tr[i].a), cy(tr[i].a));
      for (let q = i; q < j; q++) c.lineTo(...((q === tr.length - 1 && p < 1 ? [hx, hy] : [cx(tr[q].b), cy(tr[q].b)]) as [number, number]));
      c.setLineDash(k < 0 ? [S * 0.1, S * 0.16] : []);
      Object.assign(c, { strokeStyle: k < 0 ? "rgba(67,74,116,0.42)" : DYES[k < 8 ? k : i % 8], globalAlpha: k < 0 ? 1 : 0.62, lineWidth: k < 0 ? Math.max(1.5, S * 0.08) : Math.max(3, S * 0.2) });
      c.stroke();
    }
    c.setLineDash([]);
    // ヒント（にじいろの 点。2 秒）
    const ha = Math.min(1, (now - hint.t) / 150, (hint.t + HINT_MS - now) / 300);
    for (let i = 1; ha > 0 && i < hint.path.length; i++) {
      Object.assign(c, { globalAlpha: ha * (calm() ? 1 : 0.75 + 0.25 * Math.sin(now / 120 - i * 0.6)), fillStyle: DYES[(i - 1) % 8], strokeStyle: NAVY, lineWidth: Math.max(1, S * 0.03) });
      c.beginPath();
      c.arc(cx(hint.path[i]), cy(hint.path[i]), Math.max(2.5, S * 0.13), 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.globalAlpha = 1;
    // しずく
    for (let k = 0; k < 8; k++) if (!(run.got & (1 << k))) put(c, dropImg(k), cx(m.drops[k]), cy(m.drops[k]) + S * 0.02, S * 0.6);
    // しろ（ぴょん・かべに こつん・ゴールで にこにこ）
    const lift = Math.sin(Math.PI * p) * S * 0.26;
    const b = now - bump.t < 150 && !calm() ? Math.sin(((now - bump.t) / 150) * Math.PI) * S * 0.12 : 0;
    c.setTransform(1, 0, 0, 1, Math.round(hx + [0, b, 0, -b][bump.d]), Math.round(hy - lift + [-b, 0, b, 0][bump.d] - S * 0.04));
    c.rotate(hop && p < 1 && hop.d % 2 ? (hop.d === 1 ? 1 : -1) * Math.sin(Math.PI * p) * 0.16 : 0);
    put(c, shiroImg(!!run.result || now < happyTill, run.got === ALL ? 8 : run.color), 0, 0, S * 0.96);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // しずくの 光と 音の名前・行けない マスの ×
    fx = fx.filter((f) => now - f.t < 900);
    for (const f of fx) {
      const [age, x, y] = [(now - f.t) / 900, cx(f.cell), cy(f.cell)];
      if (f.k < 0) {
        Object.assign(c, { globalAlpha: 1 - age, strokeStyle: DYES[0], lineWidth: Math.max(2, S * 0.08) });
        for (const s of [1, -1]) pencil(c, [[x - S * 0.2 * s, y - S * 0.2], [x + S * 0.2 * s, y + S * 0.2]]);
        continue;
      }
      for (let j = 0; j < 8 && !calm() && age < 0.5; j++) {
        const [a, r] = [(j / 8) * Math.PI * 2, S * (0.2 + age * 1.6)];
        Object.assign(c, { globalAlpha: 1 - age * 2, fillStyle: DYES[f.k] });
        c.fillRect(x + Math.cos(a) * r - S * 0.05, y + Math.sin(a) * r - S * 0.05, S * 0.1, S * 0.1);
      }
      const px = Math.round(Math.max(13, S * 0.62));
      const ty = Math.max(px * 0.7, y - S * 0.7 - (calm() ? 0 : age * S * 0.8));
      Object.assign(c, { globalAlpha: age < 0.7 ? 1 : (1 - age) / 0.3, font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, px * 0.24), strokeStyle: NAVY, fillStyle: DYES[f.k] });
      c.strokeText(SOL[f.k], x, ty);
      c.fillText(SOL[f.k], x, ty);
    }
    c.globalAlpha = 1;
    // 紙ふぶき
    for (const q of bits) {
      c.setTransform(Math.cos(q.r), Math.sin(q.r), -Math.sin(q.r), Math.cos(q.r), q.x, q.y);
      c.fillStyle = q.c;
      c.fillRect(-Wd * 0.009, -Wd * 0.014, Wd * 0.018, Wd * 0.028);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ── 時間 ── */

  const hopping = (now: number) => !!hop && !calm() && now - hop.t < T.hop;
  const busy = (now: number) => hopping(now) || want >= 0 || route.length > 0 || (auto && !!held) || fx.length > 0 || bits.length > 0 || now - hint.t < HINT_MS + 40 || now - bump.t < 160;
  function kick() {
    if (raf || !c || gone || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!c || gone) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (run && !run.result && !hopping(now)) {
      if (want !== -1) {
        auto = tryMove(want, now) && !!held;
        [want, nextAt] = [-1, now + T.hold];
      } else if (route.length && now >= nextAt) {
        const d = dirTo(run.m, run.at, route.shift() as number);
        if (d === -1 || !canGo(run.m, run.at, d)) route = [];
        else move(d, now);
        nextAt = now + T.step;
        if (!route.length) stopped(false);
      } else if (auto && held && now >= nextAt) {
        // 歩きつづける：おしている向き → 曲がり角なら ついていく → ほかは とまる
        const came = run.last === -1 ? -1 : turn(run.last);
        const ways = waysOf(run.m, run.at).filter((d) => d !== came);
        const d = ways.includes(held.dir) ? held.dir : ways.length === 1 && came >= 0 ? ways[0] : -1;
        if (d !== -1) move(d, now);
        else {
          auto = false;
          stopped(true);
        }
        nextAt = now + T.step;
      }
    }
    for (const q of bits) {
      q.t += dt;
      q.vy = Math.min(Wd * 0.5, q.vy + Wd * 0.35 * dt);
      [q.x, q.y, q.r] = [q.x + (q.vx + Math.sin(q.t * 6) * Wd * 0.06) * dt, q.y + q.vy * dt, q.r + q.vr * dt];
    }
    bits = bits.filter((q) => q.y < Wd + 20 && q.t < 4);
    draw(now);
    if (busy(now)) raf = window.requestAnimationFrame(loop);
  }
  /** 1 秒ごとに 時計の字を かえる（時計が うごいている間だけ） */
  function tick() {
    tickT = 0;
    if (!run?.since) return;
    const e = elapsed(run);
    hooks.ui({ sec: Math.floor(e / 1000) });
    tickT = window.setTimeout(tick, 1000 - (e % 1000) + 8);
  }
  function pauseClock() {
    if (run?.since) [run.ms, run.since] = [run.ms + clock() - run.since, 0];
    window.clearTimeout(tickT);
    tickT = 0;
  }
  /** とまった（読み上げに、いける ほうを 知らせる） */
  function stopped(tell: boolean) {
    if (!run || run.result) return;
    const n = waysOf(run.m, run.at).length;
    hooks.ui({ where: whereOf(run) });
    if (tell) hooks.say(n === 1 ? "いきどまり。" : `${n >= 3 ? "わかれみち" : "とまった"}。いける ほう：${waysText(run.m, run.at)}。`);
  }

  /* ── うごく ── */

  function tryMove(d: Dir, now: number) {
    if (!run || run.result) return false;
    if (canGo(run.m, run.at, d)) {
      move(d, now);
      return true;
    }
    bump = { t: now, d };
    ring("pluck", 0.1, [-17]);
    hooks.say(`${DIR[d]}は かべ。いける ほう：${waysText(run.m, run.at)}。`);
    kick();
    return false;
  }
  function move(d: Dir, now: number) {
    if (!run) return;
    const r = run;
    const [a, b] = [r.at, stepOf(r.m, r.at, d)];
    r.started = true;
    if (!r.since) {
      r.since = now;
      hooks.ui({ phase: "play" });
      window.clearTimeout(tickT);
      tick();
    }
    [r.at, r.last, r.steps, hop] = [b, d, r.steps + 1, { a, b, d, t: now }];
    r.trail.push({ a, b, k: r.got === ALL ? 8 : r.color });
    if (r.trail.length > 700) r.trail.splice(0, r.trail.length - 700);
    ring("pop", 0.05, [r.steps % 2 ? -5 : -7]);
    const k = r.m.drops.indexOf(b);
    if (k >= 0 && !(r.got & (1 << k))) {
      [r.got, r.color, happyTill] = [r.got | (1 << k), k, now + 650];
      fx.push({ t: now, cell: b, k });
      ring("box", 0.42, [SCALE[k]]);
      ring("bell", 0.2, [SCALE[k] + 12], 0, 0.05);
      if (r.got === ALL) ring("box", 0.28, SCALE.map((x) => x + 12), 0.07, 0.3);
      hooks.ui({ got: r.got });
      hooks.say(r.got === ALL ? "8\u00a0色 ぜんぶ ひろった！ しろの バンダナが にじいろに なった！" : `${COLOR[k]}の しずく（${SOL[k]}）を ひろった！ ${nb(count8(r.got), "こ目")}。`);
    }
    if (b === r.m.exit) finish(r);
    kick();
  }
  /** ゴール：記録・コインは すぐ。けっかの札は 少しあと（紙ふぶき）、おねがい・ひみつは その 0.8 秒後 */
  function finish(r: Run) {
    pauseClock();
    [held, auto, want, route] = [null, false, -1, []];
    const [rec, day] = [getRec(), todayKey()];
    const daily = r.mode === "daily" && r.day === day;
    const firstDaily = daily && rec.done.dailyDay !== day;
    const prev = r.mode === "daily" ? (daily && !firstDaily ? rec.best.daily : 0) : rec.best[r.mode];
    const [ms, nToday] = [Math.max(100, Math.round(r.ms)), rec.coinDay === day ? rec.coinN : 0];
    const coins = firstDaily ? DAILY_COIN : nToday < COIN_MAX ? 1 : 0;
    const [done, best] = [{ ...rec.done }, { ...rec.best }];
    if (r.mode !== "daily") [done[r.mode], best[r.mode]] = [done[r.mode] + 1, prev ? Math.min(prev, ms) : ms];
    else if (daily) [done.dailyDay, best.daily] = [day, prev ? Math.min(prev, ms) : ms];
    saveRec({ v: 1, done, best, coinDay: day, coinN: nToday + (coins === 1 ? 1 : 0) });
    if (coins) addCoins(coins);
    const res = (r.result = { mode: r.mode, ms, steps: r.steps, got: count8(r.got), hints: r.hints, better: prev > 0 && ms < prev, first: r.mode !== "daily" && !prev, coins });
    [owe.track, owe.unlock] = [true, r.mode === "big"];
    ring("box", 0.36, [0, 4, 7, 12], 0.09, 0.08);
    ring("bell", 0.28, [12, 16, 19], 0, 0.5);
    if (!calm()) bits = Array.from({ length: 72 }, (_, i) => ({ x: rand() * Wd, y: -rand() * Wd * 0.5, vx: (rand() - 0.5) * Wd * 0.3, vy: Wd * (0.1 + rand() * 0.25), r: rand() * 6, vr: (rand() - 0.5) * 12, c: DYES[i % 8], t: 0 }));
    hooks.ui({ phase: "done", sec: Math.floor(ms / 1000), where: "" });
    hooks.say("ゴール！");
    window.clearTimeout(showT);
    showT = window.setTimeout(
      () => {
        if (gone || run !== r) return;
        hooks.ui({ result: res, armed: false });
        hooks.say(resultText(res, getRec().best[r.mode]));
        payT = window.setTimeout(payOut, T.pay);
        armT = window.setTimeout(() => hooks.ui({ armed: true }), T.arm);
      },
      calm() ? 0 : T.show,
    );
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("meiro");
    if (owe.unlock) unlock("meiro");
    owe.track = owe.unlock = false;
  }
  const fresh = (mode: Mode, m: Maze, day: string): Run => ({ mode, m, day, at: m.start, last: -1, steps: 0, got: 0, color: -1, trail: [], hints: 0, ms: 0, since: 0, started: false, result: null });
  /** めいろを ひらく（keep とちゅうの つづき（ゴールした めいろを もう一度 えらんだら 新しく）・again 同じ めいろを はじめから・next 新しい めいろ） */
  function open(mode: Mode, how: How, seed = Math.floor(rand() * 2 ** 31), quiet = false) {
    payOut();
    pauseClock();
    [held, auto, want, route, hop, fx, bits, hint] = [null, false, -1, [], null, [], [], { t: -1e9, path: [] }];
    [showT, armT].forEach(window.clearTimeout);
    const day = todayKey();
    let r = runs.get(mode);
    if (mode === "daily" && r && r.day !== day) r = undefined;
    if (how === "keep" && r?.result && r === run) how = "next";
    if (how === "again" && r) r = fresh(mode, r.m, r.day);
    else if (how === "next" || !r) {
      const d = mode === "daily" ? dailyOf(day) : null;
      r = fresh(mode, makeMaze(d ? d.n : (MODES.find((x) => x.id === mode)?.n ?? 7), d ? d.seed : seed), day);
    }
    runs.set(mode, (run = r));
    hooks.ui({ mode, n: r.m.n, phase: phaseOf(r), sec: Math.floor(r.ms / 1000), got: r.got, hints: r.hints, result: r.result, armed: !!r.result, where: r.result ? "" : whereOf(r), ready: true, low: r.m.start >= r.m.n });
    if (!quiet) hooks.say(r.result ? "ゴールした めいろです。" : `${whereOf(r)}${r.started ? "うごかすと、つづきから。" : "家から 出口の 旗まで、しろを つれていこう。"}`);
    draw();
    kick();
  }
  function hold(why: Why) {
    [held, auto, want, route] = [null, false, -1, []];
    if (!run?.since || run.result) return false;
    pauseClock();
    hooks.ui({ phase: "held", sec: Math.floor(run.ms / 1000) });
    hooks.say(`${HOLD[why]} うごかすと、つづきから。`);
    return true;
  }
  function layout() {
    const w = Math.round(cv.getBoundingClientRect().width * Math.min(2, window.devicePixelRatio || 1));
    if (!c || w < 40) return;
    if (w !== Wd) [Wd, cv.width, cv.height, bg] = [w, w, w, null];
    draw();
  }
  function near() {
    if (c || gone || !(c = cv.getContext("2d"))) return;
    font = getComputedStyle(cv).fontFamily || "sans-serif";
    if (!run) open("easy", "keep", undefined, true);
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${font}`, "ドレミファソラシ").then(() => draw(), () => {});
  }

  const onTheme = () => ((bg = null), draw());
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const onBlur = () => hold("hidden");
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", payOut);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    hold,
    select: (mode: Mode, how: How) => (near(), open(mode, how)),
    /** おした（向き d。はなすまで 歩きつづける） */
    press(d: Dir, src: Src) {
      near();
      if (!run || run.result) return;
      const now = clock();
      [held, route] = [{ dir: d, src }, []];
      if (hopping(now)) want = d;
      else [auto, nextAt] = [tryMove(d, now), now + T.hold];
      kick();
    },
    release(src: Src, d?: Dir) {
      if (!held || held.src !== src || (d !== undefined && held.dir !== d)) return;
      [held, auto] = [null, false];
      if (run && !run.result) hooks.ui({ where: whereOf(run) });
    },
    /** マスを おした：まっすぐか、わかれ道の ない みちなら、そこまで 歩く */
    tap(x: number, y: number) {
      if (!run || run.result || !c) return;
      const [r, { m, at }] = [cv.getBoundingClientRect(), run];
      const k = Wd / Math.max(1, r.width);
      const [gx, gy, ax, ay] = [Math.floor(((x - r.left) * k - ox) / S), Math.floor(((y - r.top) * k - ox) / S), at % m.n, Math.floor(at / m.n)];
      if (gx < 0 || gy < 0 || gx >= m.n || gy >= m.n || gy * m.n + gx === at) return;
      const p = pathOf(m, at, gy * m.n + gx);
      const straight = (gx === ax || gy === ay) && p.length - 1 === Math.abs(gx - ax) + Math.abs(gy - ay);
      if (straight || !p.slice(1, -1).some((q) => waysOf(m, q).length > 2)) [held, auto, want, route, nextAt] = [null, false, -1, p.slice(1), 0];
      else {
        fx.push({ t: clock(), cell: gy * m.n + gx, k: -1 });
        ring("pluck", 0.12, [-10]);
        hooks.say("そこへは、わかれみちで えらびながら すすもう。");
      }
      kick();
    },
    hint() {
      near();
      if (!run || run.result || run.hints >= HINTS) return;
      hint = { t: clock(), path: pathOf(run.m, run.at, run.m.exit) };
      ring("swish", 0.2, [0]);
      hooks.ui({ hints: ++run.hints });
      hooks.say(`ヒント：${routeText(run.m, hint.path)}。のこり ${nb(HINTS - run.hints, "回")}。`);
      kick();
    },
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else if (run?.since) hold("away");
    },
    destroy() {
      payOut();
      pauseClock();
      gone = true;
      [showT, armT].forEach(window.clearTimeout);
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", payOut);
      c = null;
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ mode: run?.mode, phase: run && phaseOf(run), n: run?.m.n, seed: run?.m.seed, at: run?.at, start: run?.m.start, exit: run?.m.exit, drops: run?.m.drops, steps: run?.steps, got: run?.got, color: run?.color, ms: run && Math.round(elapsed(run)), hints: run?.hints, trail: run?.trail.length, left: run ? pathOf(run.m, run.at, run.m.exit).length - 1 : -1, raf: raf > 0, held, auto, route: route.length, fx: fx.length, bits: bits.length, owe: { ...owe }, rec: getRec(), ready: !!c, seen, S, Wd, ox }),
          maze: () => run && { n: run.m.n, open: run.m.open, start: run.m.start, exit: run.m.exit, drops: run.m.drops, ways: waysOf(run.m, run.at) },
          mode: (mode: Mode, how: How = "keep") => open(mode, how),
          seed: (s: number) => run && open(run.mode === "daily" ? "normal" : run.mode, "next", s),
          go: (d: Dir) => tryMove(d, clock()),
          /** 出口の stop マス手前まで、いちばん短い みちを 一気に 歩く（しずくも ひろう） */
          solve(stop = 0) {
            const p = run ? pathOf(run.m, run.at, run.m.exit) : [];
            for (let i = 1; i < p.length - stop && run && !run.result; i++) move(dirTo(run.m, p[i - 1], p[i]) as Dir, clock());
            return run?.steps ?? -1;
          },
          to: (cell: number) => (run && ([run.at, run.last] = [cell, -1]), draw()),
          /** マスの まん中の 画面の座標（本物の指・マウスで 押す用） */
          xy(cell: number) {
            const r = cv.getBoundingClientRect();
            return run ? [r.left + (cx(cell) * r.width) / Math.max(1, Wd), r.top + (cy(cell) * r.width) / Math.max(1, Wd)] : null;
          },
          near,
          /** 1 コマを描く 時間（ミリ秒。withBg なら 下絵も 描きなおす） */
          bench(k = 60, withBg = false) {
            const t0 = clock();
            for (let i = 0; i < k; i++) {
              if (withBg) bg = null;
              draw();
            }
            return (clock() - t0) / k;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

const KEYS: Record<string, Dir> = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3 };
/** 指を これだけ（px）うごかしたら 1 マス */
const SWIPE = 14;
/** 十字の ならび（上・左・下・右） */
const PAD: readonly Dir[] = [0, 3, 2, 1];

export function SecretMeiro() {
  const rec = useRec();
  const day = useDay();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const touch = useRef<{ id: number; x: number; y: number; t: number; d: Dir | -1 } | null>(null);
  const lastPad = useRef(-1e9);

  useEffect(() => {
    const [cv, stage] = [cvRef.current, stageRef.current];
    if (!cv || !stage) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), say: (t) => setSaid((s) => (s === t ? `${t} ` : t)) });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    // 章が近づいたら（手があいたときに）めいろを作って描く・めいろが かくれたら 時計を止める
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
    if (DEV) wnd.__muchuMeiro = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuMeiro;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // けっかの札が出たら、見える所へ
  useEffect(() => {
    if (ui.result) resRef.current?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
  }, [ui.result]);

  const choose = (mode: Mode, how: How, e: ReactMouseEvent) => {
    primeAudio();
    gameRef.current?.select(mode, how);
    // キーで えらんだ・けっかの札の ボタン（札は きえる）：めいろを えらんでおく
    if (e.detail === 0 || how !== "keep") stageRef.current?.focus({ preventScroll: true });
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    gameRef.current?.near();
    if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, d: -1 };
  };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = touch.current;
    const [dx, dy] = p ? [e.clientX - p.x, e.clientY - p.y] : [0, 0];
    if (!p || p.id !== e.pointerId || Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
    [p.x, p.y] = [e.clientX, e.clientY];
    if (d !== p.d) gameRef.current?.press((p.d = d), "touch");
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = touch.current;
    if (!p || p.id !== e.pointerId) return;
    touch.current = null;
    // スマホは、指をはなしたときにしか音の用意ができない
    if (!audioReady()) primeAudio();
    if (p.d < 0 && e.timeStamp - p.t < 600) gameRef.current?.tap(e.clientX, e.clientY);
    gameRef.current?.release("touch");
  };
  const lost = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (touch.current?.id !== e.pointerId) return;
    touch.current = null;
    gameRef.current?.release("touch");
  };
  const padDown = (d: Dir) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    lastPad.current = clock();
    gameRef.current?.press(d, "pad");
  };
  const padUp = () => {
    lastPad.current = clock();
    if (!audioReady()) primeAudio();
    gameRef.current?.release("pad");
  };
  // 十字を キー・読み上げで押した（指・マウスは padDown で もう うごいた）
  const padClick = (d: Dir) => () => {
    if (clock() - lastPad.current < 700) return;
    primeAudio();
    gameRef.current?.press(d, "pad");
    gameRef.current?.release("pad");
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey || !(e.target as HTMLElement).matches(".hs-mz-stage, .hs-mz-pad button")) return;
    if (e.key === "Escape") return void (g.hold("stop") && e.preventDefault());
    const d = KEYS[e.key] ?? KEYS[e.code];
    if (d === undefined) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    g.press(d, "key");
  };
  const keyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const d = KEYS[e.key] ?? KEYS[e.code];
    if (d !== undefined) gameRef.current?.release("key", d);
  };

  const r = ui.result;
  const subOf = (id: Mode, n: number) => {
    const t = id === "daily" ? (day && rec.done.dailyDay === day ? rec.best.daily : 0) : rec.best[id];
    return t ? `✓ ${mmss(t)}` : id === "daily" ? "日がわり" : `${n}×${n}`;
  };
  const noHint = ui.hints >= HINTS || ui.phase === "done" || !ui.ready;

  return (
    <section className="hm-sec hs-mz" aria-labelledby="hs-mz-h">
      <div className="hm-wrap">
        <h2 id="hs-mz-h" className="hm-h2 px-title">
          白紙<wbr />めいろ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"しろを 出口まで"}</span>{" "}
          <span className="keep">{"つれていこう。"}</span>
          <span className="keep">{"8\u00a0色の しずくも"}</span>{" "}
          <span className="keep">{"ひろえるかな？"}</span>
        </p>

        <div className="hs-mz-game" onKeyDown={key} onKeyUp={keyUp}>
          <div className="hs-mz-modes" role="group" aria-label="めいろを えらぶ">
            {MODES.map((md) => (
              <button key={md.id} type="button" className="hs-mz-mode" aria-pressed={ui.mode === md.id} onClick={(e) => choose(md.id, "keep", e)}>
                <b>{md.id === "daily" ? <><span className="keep">きょうの</span> <span className="keep">めいろ</span></> : md.name}</b>
                <small>{subOf(md.id, md.n)}</small>
              </button>
            ))}
          </div>

          <div className="hs-mz-box">
            <div className="hs-mz-hud">
              <p className="hs-mz-time">
                <Pixels rows={CLOCK} size={17} />
                <span className="sr-only">タイム</span>
                <b>{mmss(ui.sec * 1000)}</b>
              </p>
              <div className="hs-mz-drops" role="img" aria-label={`ひろった しずく ${count8(ui.got)} / 8`}>
                {DYES.map((col, i) => <i key={col} className={ui.got & (1 << i) ? "is-on" : undefined} style={{ "--c": col } as CSSProperties} />)}
              </div>
              <button type="button" className="hs-mz-hint" aria-disabled={noHint || undefined} onClick={() => !noHint && gameRef.current?.hint()}>
                ヒント<small>{`のこり\u00a0${HINTS - ui.hints}`}</small>
              </button>
            </div>
            <div
              ref={stageRef} className="hs-mz-stage" tabIndex={0} role="group" aria-label="めいろ（矢印キーで しろが うごく）" aria-describedby="hs-mz-where"
              onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={lost} onLostPointerCapture={lost} onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`白紙めいろの 絵（${ui.n} × ${ui.n}）。家から 旗まで、しろを つれていく`} />
              {ui.phase === "ready" && ui.ready && <span className={ui.low ? "hs-mz-tip is-top" : "hs-mz-tip"} aria-hidden="true">なぞると うごくよ</span>}
            </div>
          </div>

          <div className="hs-mz-side">
            {r ? (
              <div ref={resRef} className="hs-mz-res" role="group" aria-labelledby="hs-mz-res-t">
                <p id="hs-mz-res-t" className="hs-mz-res-t px-title">{r.mode === "daily" ? "きょうの めいろ、ゴール！" : "ゴール！"}</p>
                <dl>
                  <div><dt>タイム</dt><dd>{timeText(r.ms)}</dd></div>
                  <div><dt>あるいた</dt><dd>{nb(r.steps, "マス")}</dd></div>
                  <div><dt>しずく</dt><dd>{`${r.got} / 8`}</dd></div>
                </dl>
                <p className="hs-mz-tags">
                  {r.better && <em>ベスト こうしん！</em>}
                  {r.first && <em>はじめての ゴール！</em>}
                  {r.got === 8 && <em>{"8\u00a0色 ぜんぶ！"}</em>}
                  {r.coins > 0 && <span className="keep">{`コイン +${r.coins}`}</span>}
                  {r.hints > 0 && <span className="keep">{`ヒント ${nb(r.hints, "回")}`}</span>}
                </p>
                <div className="hs-mz-res-b">
                  <button type="button" className="hm-btn hm-btn--main" aria-disabled={!ui.armed || undefined} onClick={(e) => ui.armed && choose(r.mode === "daily" ? "normal" : r.mode, "next", e)}>つぎの めいろ</button>
                  <button type="button" className="hm-btn" aria-disabled={!ui.armed || undefined} onClick={(e) => ui.armed && choose(r.mode, "again", e)}>もういちど</button>
                </div>
              </div>
            ) : (
              <div className="hs-mz-pad" role="group" aria-label="しろを うごかす ボタン">
                {PAD.map((d) => (
                  <button key={d} type="button" className={`is-${d}`} aria-label={`${DIR[d]}へ`} onPointerDown={padDown(d)} onPointerUp={padUp} onPointerCancel={padUp} onLostPointerCapture={padUp} onClick={padClick(d)} onContextMenu={(e) => e.preventDefault()}>
                    <Pixels rows={ARROW} size={24} />
                  </button>
                ))}
              </div>
            )}
            <p className="hs-mz-note">
              <span className="keep">{"8\u00a0色の しずくを"}</span> <span className="keep">ぜんぶ ひろうと、</span>
              <span className="keep">しろの バンダナが</span> <span className="keep">にじいろに！</span>
            </p>
            <SoundSwitch />
            <p className="hs-mz-keys">
              <span className="keep">キーボードでも</span> <span className="keep">あそべます</span>
              <span className="keep">（めいろを えらんで、</span>
              <span className="keep">矢印キーか W・A・S・D。</span>
              <span className="keep">おしたままで</span> <span className="keep">歩きつづける）</span>
            </p>
          </div>
        </div>
        <p id="hs-mz-where" className="sr-only">{ui.where}</p>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
