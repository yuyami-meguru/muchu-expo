"use client";

/*
 * しろの花だん（ひみつのホーム）。v0.44.0（2026-12-03 ユーザー「14 周目も足す」）。
 * 6 つの紙の鉢に たねを うえて、毎日 水を やる。5 回（ちがう日）で 花が咲き、つんで 押し花のしおりに できる。
 * - 鉢：あき → たね（0 回）→ 芽 → ふた葉 → 葉っぱ → つぼみ → 花（5 回）。1 つの鉢に 1 日 1 回で、［水を やる］は うえた鉢ぜんぶに まとめて。
 *   かれない・へらない（休んだ日は、ただ待っている）。水を やるたびに、鉢の白いバンダナが 左から そまる。咲いたあとも、毎日 水を やれる
 *   花が 3 つ 咲いているあいだは、白い紙のちょうが あそびに くる
 * - たねは 8 つ（バンダナの 8 色。花の形は みんなちがう）。1 つ PRICE コイン。はじめの 2 こは むりょう（START.free）。
 *   鉢が ぜんぶ あいていて、たねも コインも 足りないときは、しろが 1 つ くれる（だれも 行きどまりに ならない）。
 *   まちがえて うえたら、はじめの水の前だけ［たねを もどす］（むりょうの たねに なって もどる）
 * - 水を やったとき：その日はじめてなら track("garden")（1 日 1 回）。咲いた花 1 つごとに addCoins(BLOOM_COIN) と、花の色の紙ふぶき。
 *   咲いた数の合計が 3 つ以上なら unlock("garden")（水の動きのあと。とちゅうで ページを離れても渡す）
 * - 四つ葉のクローバー：その日はじめての水やりで 1 / 12。出ないまま 20 回目には かならず。addCoins(CLOVER_COIN)・unlock("clover")。その日は、しろの横に ある
 * - 押し花ノート：つんだ花（色と日づけ。新しい MAX_PRESSED まいまで）。しおりの画像（PNG）で保存（保存のしかたは、しろのおきがえ・白紙ふくわらいと同じ）
 * - 記録は、その端末の localStorage の muchu-garden（type Rec）にだけ。日づけは "YYYY-MM-DD"（todayKey）。読めない・書けないブラウザでも遊べる
 * - 音（［音を出す］の人だけ）：水・うえる・のびる・咲く・四つ葉・つむ。動きを減らす設定：ゆれる・しずく・はねる・紙ふぶきを しない
 * - 手元（next dev）だけ：window.__muchuGarden（下の DEV）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { useDay } from "./secret-mission";
import { DressedShiro, DYE_NAMES, DYES, figureOf, getCloset, PathList, type Paths } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, emit, getSaved, primeAudio, spendCoins, todayKey, track, unlock, useCoins } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-garden.css";

/** 咲くまでの 水やりの回数・たねの ねだん・咲いたとき と 四つ葉の コイン */
const BLOOM = 5;
const PRICE = 5;
const BLOOM_COIN = 8;
const CLOVER_COIN = 10;
/** 四つ葉は 1 / CLOVER_ODDS。出ないまま CLOVER_SURE 回目の水やりには、かならず */
const CLOVER_ODDS = 12;
const CLOVER_SURE = 20;
const MAX_PRESSED = 120;
/** 押し花ノートに はじめに ならべる数 */
const SHOW = 8;
/** 水が かかる長さ（ミリ秒。CSS の hs-gd-rain と同じ）。このあと、のびた すがたに かわる */
const RAIN_MS = 1000;
const FILE = "muchu-oshibana.png";
const STAGES = ["たね", "芽", "ふた葉", "葉っぱ", "つぼみ", "花"] as const;

/* ───── ドット絵（1 文字 1 マス。c＝花の色・C＝そのかげ・h＝明るい色。鉢と花で、よこ 21 × たて 33 マス） ───── */

type Rows = readonly string[];
type Part = readonly [x: number, y: number, rows: Rows];
const SHADES = ["#a82a24", "#c76a12", "#c99b14", "#2f8f57", "#45a5d6", "#25398a", "#5f4ed0", "#c4568f"] as const;
const TINTS = ["#f28a82", "#fbc478", "#fdeb9a", "#b7e6c6", "#c6ecfd", "#7f9bea", "#bfb3fb", "#f9bfd9"] as const;
const PAL: Record<string, string> = { k: "#1f2547", w: "#ffffff", l: "#c9d3e6", g: "#5fbe85", G: "#2f8f57", i: "#b7e6c6", y: "#f7d03a", O: "#c76a12", t: "#c99a52", T: "#8a5a22", D: "#5f3c14", s: "#7fd0f5", S: "#45a5d6" };

const painted = new Map<string, Paths>();
/** 絵を重ねて、色ごとの線（path）にまとめる（横に続く同じ色は 1 つの四角に）。同じ絵（key と色）は使い回す */
function paint(key: string, color: number, parts: readonly Part[]): Paths {
  const id = `${key}/${color}`;
  const hit = painted.get(id);
  if (hit) return hit;
  const g = Array.from({ length: 33 }, () => new Array<string>(21).fill(""));
  for (const [x, y, rows] of parts)
    rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        const f = ch === "c" ? DYES[color] : ch === "C" ? SHADES[color] : ch === "h" ? TINTS[color] : PAL[ch];
        if (f) g[y + j][x + i] = f;
      }),
    );
  const by = new Map<string, string>();
  g.forEach((line, j) => {
    for (let i = 0, n = 1; i < line.length; i += n, n = 1) {
      while (i + n < line.length && line[i + n] === line[i]) n++;
      if (line[i]) by.set(line[i], `${by.get(line[i]) ?? ""}M${i} ${j}h${n}v1h-${n}z`);
    }
  });
  const out = [...by].map(([fill, d]) => ({ fill, d }));
  painted.set(id, out);
  return out;
}

/** 8 つの花（バンダナの 8 色の順）。name の「|」は、折り返してよい所 */
const FLOWERS: readonly { name: string; rows: Rows }[] = [
  { name: "チュー|リップ", rows: [".k...k...k.", "kck.kck.kck", "kcCkkhckCck", "kcCkhcckCck", "kcCkhcckCck", "kcCkccckCck", "kcckccckcck", "kccccccccck", ".kccccccCk.", ".kcccccCCk.", "..kkCCCkk..", "....kkk...."] },
  { name: "ゆり", rows: [".......k.......", "......kck......", ".....kchck.....", "..kkkkchckkkk..", ".kccckchckccck.", ".kcchcCcCchcck.", "..kcchhyhhcck..", "...kkCyOyCkk...", "..kcchhyhhcck..", ".kcchcCcCchcck.", ".kccckchckccck.", "..kkkkchckkkk..", ".....kchck.....", "......kck......", ".......k......."] },
  { name: "ひま|わり", rows: [".....kk.kk.....", "..kkkcckcckkk..", ".kcckccccckcck.", ".kccckkkkkccck.", "..kckTTTTTkck..", "kkckTTtTtTTkckk", "kcckTtTTTtTkcck", ".kckTTTtTTTkck.", "kcckTtTTTtTkcck", "kkckTTtTtTTkckk", "..kckTTTTTkck..", ".kccckkkkkccck.", ".kcckccccckcck.", "..kkkcckcckkk..", ".....kk.kk....."] },
  { name: "あじ|さい", rows: ["...kkk.kkk...", "..khwhkhwhk..", ".kkhchchchkk.", "khchwhchwhchk", "kwhchchchchwk", "khchwhchwhchk", ".kchchchchck.", "khcCwhchwCchk", "kcCcCcCcCcCck", ".kkcCchcCckk.", "..kCcCcCcCk..", "...kkkkkkk..."] },
  { name: "ネモ|フィラ", rows: [".....kkkkk.....", "....kccccck....", ".kkkkccccckkkk.", "kcccCkccckCccck", "kccccCcwcCcccck", "kcccccwwwccccck", ".kcccwwywwccck.", "..kkcwwwwwckk..", "..kcCwwwwwCck..", ".kcccCwCwCccck.", ".kccccckccccck.", ".kcccck.kcccck.", "..kkkk...kkkk.."] },
  { name: "あさ|がお", rows: ["....kkkkkkk....", "..kkhhcwchhkk..", ".khcccCwCccchk.", ".khccccwcccchk.", "khwwcccwcccwwhk", "kccwwwcwcwwwcck", "kccccwwywwcccck", "kcccccyyyccccck", "khccccwywcccchk", ".khcccwwwccchk.", ".kcccwwcwwccck.", "..kkwwcccwwkk..", "....kkkkkkk...."] },
  { name: "ラベン|ダー", rows: ["....k....", "...kck...", "..khcck..", "..kcCck..", ".khckhck.", ".kcckcck.", "..kkckk..", ".khckhck.", "kcckCkcck", "kCckckcCk", ".kkhcckk.", ".khckhck.", "kcckCkcck", "kCckckcCk", ".kkkCkkk."] },
  { name: "コス|モス", rows: ["....kk...kk....", "...kcck.kcck...", "...kchckchck...", ".kkkcccCccckkk.", "kcccCccCccCccck", "kchccCCCCCcchck", ".kcccCyyyCccck.", "..kCCCyOyCCCk..", ".kcccCyyyCccck.", "kchccCCCCCcchck", "kcccCccCccCccck", ".kkkcccCccckkk.", "...kchckchck...", "...kcck.kcck...", "....kk...kk...."] },
];
const nameOf = (color: number) => FLOWERS[color].name.replace("|", "");
/** 花を、よこ 15 マスの まん中に（bottom は、花の下のはしの行） */
const headOf = (color: number, x: number, bottom: number): Part => {
  const { rows } = FLOWERS[color];
  return [x + (15 - rows[0].length) / 2, bottom + 1 - rows.length, rows];
};
const SEED: Rows = [".kkk.", "khcck", "kccCk", ".kkk."];
const SPROUT: Rows = ["...kk....", "..khck...", "..kcck.g.", "...kkGgg.", "....GGg..", "....G....", "....G...."];
const FUTABA: Rows = [".gg.....gg.", "ggGg...gGgg", ".ggGg.gGgg.", "...gGGGg...", ".....G.....", ".....G.....", ".....G.....", ".....G....."];
const STEM: Rows = [".......G.......", ".......G.......", ".gg....G....gg.", "gGgg...G...ggGg", ".gGgg..G..ggGg.", "..gGgg.G.ggGg..", "...gGgGGGgGg...", ".....gGGGg.....", ".......G......."];
const HAPPA: Rows = [".......g.......", "......gGg......", "..gg..gGg..gg..", ".gGgg.gGg.ggGg.", "..gGgg.G.ggGg..", "....gGgGgGg...."];
const BUD: Rows = ["...k...", "..kck..", ".khcck.", ".khcCk.", "kGccCGk", "kgGcGgk", ".kgGgk.", "..kGk.."];
/** 茎と葉（水やりの回数ごと）と、その上の つぼみ・花（別に描いて、ゆらす） */
const BODY: readonly (readonly Part[])[] = [[[8, 19, SEED]], [[6, 15, SPROUT]], [[5, 14, FUTABA]], [[3, 13, STEM], [3, 8, HAPPA]], [[3, 13, STEM], [10, 10, ["G", "G", "G"]]], [[3, 13, STEM]]];
const topOf = (stage: number, color: number): Part => (stage === BLOOM ? headOf(color, 3, 14) : [7, 3, BUD]);
/** 鉢（b・d は白いバンダナの帯。水やりの回数だけ、左から そまる。stage -1 は あき） */
const POT: Rows = ["kkkkkkkkkkkkkkk", "kwwwwwwwwwwwwlk", "kkkkkkkkkkkkkkk", ".kwwwwwwwwwwlk.", ".kbbbbbbbbbbbk.", ".kbdbbbdbbbdbk.", ".kbbbbbbbbbbbk.", "..kwwwwwwwwlk..", "..kwwwwwwwwlk..", "...kkkkkkkkk..."];
const potOf = (stage: number, wet: boolean): Part[] => {
  const dyed = (i: number) => stage >= 0 && i - 2 < 1 + 2 * stage;
  const dye = (row: string) => [...row].map((ch, i) => (ch === "b" ? (dyed(i) ? "c" : "w") : ch === "d" ? (dyed(i) ? "w" : "l") : ch)).join("");
  return [[5, 22, [wet ? "TDTTTDTTTDT" : "tTtttTtttTt"]], [3, 23, POT.map(dye)]];
};
const CAN = paint("can", 0, [[0, 0, [".......kkkkk......", "......k.....k...k.", ".kkk.kkkkkkkkk.kwk", "k...kkswwssssskkSk", "k...kkswsssssSkSk.", "k....kswsssssSSk..", ".kkk.kssssssSSk...", "....kkssssssSk....", ".....kssssssSk....", ".....kkkkkkkkk...."]]]);
const CLOVER = paint("clover", 0, [[0, 0, ["..kk...kk..", ".kggk.kggk.", "kgiggkggigk", "kggigGigggk", ".kgggGgggk.", "..kkGiGkk..", ".kgggGgggk.", "kggigGigggk", "kgiggkggigk", ".kggkGkggk.", "..kk.G.kk..", ".....GG....", "......G...."]]]);
const CHO = paint("cho", 0, [[0, 0, ["kk.....kk", "kwkk.kkwk", "kwswkwswk", ".kwwkwwk.", "..kwkwk..", "...k.k..."]]]);
const DROP = paint("drop", 0, [[0, 0, ["..k..", ".ksk.", "kwssk", "kwssk", "ksSsk", ".kkk."]]]);

/** 絵 1 つ（w × h マス） */
const Dots = ({ paths, w, h, size }: { paths: Paths; w: number; h: number; size: number }) => (
  <svg viewBox={`0 0 ${w} ${h}`} width={size} height={(size * h) / w} shapeRendering="crispEdges" aria-hidden="true">
    <PathList paths={paths} />
  </svg>
);
const Flower = ({ color, size }: { color: number; size: number }) => <Dots paths={paint("flower", color, [headOf(color, 0, 7 + (FLOWERS[color].rows.length >> 1))])} w={15} h={15} size={size} />;
const Can = ({ size }: { size: number }) => <Dots paths={CAN} w={18} h={10} size={size} />;
const Clover = ({ size }: { size: number }) => <Dots paths={CLOVER} w={11} h={13} size={size} />;
/** 茎・葉・花（鉢なし。よこ 21 × たて 23 マス） */
const Grown = ({ stage, color }: { stage: number; color: number }) => (
  <>
    <PathList paths={paint(`body${stage}`, color, BODY[stage])} />
    {stage >= BLOOM - 1 && (
      <g className="hs-gd-head"><PathList paths={paint(`top${stage}`, color, [topOf(stage, color)])} /></g>
    )}
  </>
);
/** 押し花の しおり（23 × 44 マス） */
const Shiori = ({ color, size }: { color: number; size: number }) => (
  <svg viewBox="0 0 23 44" width={size} height={(size * 44) / 23} shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#1f2547" d="M1 4h21v40h-21z" />
    <path fill="#fffdf6" d="M2 5h19v38h-19z" />
    <path fill={TINTS[color]} opacity={0.45} d="M3 10h17v24h-17z" />
    <PathList paths={[{ fill: "#1f2547", d: "M9 5h5v4h-5z" }, { fill: DYES[color], d: "M9 0h2v5h1v2h-2v-2h-1zM12 0h2v5h-1v2h-1zM2 37h19v3h-19z" }]} />
    <g transform="translate(1 11)"><Grown stage={BLOOM} color={color} /></g>
  </svg>
);

/* ───── 記録（localStorage の muchu-garden） ───── */

/** color は 0〜7（-1 は あき）・stage は水やりの回数（5 で花）・last は さいごに水を やった日（1 回も やっていなければ ""） */
type Pot = { color: number; stage: number; last: string };
type Pressed = { color: number; day: string };
/** days は水を やった日（新しい 60 日）・streak はその合計と つづけて何日か・total は咲いた花の合計・free はもっている（むりょうの）たね・clover は四つ葉（見つけた数・さいごの日・それから水を やった回数） */
type Rec = { v: 1; pots: readonly Pot[]; pressed: readonly Pressed[]; days: readonly string[]; streak: { n: number; run: number }; total: number; free: number; clover: { n: number; day: string; dry: number } };
const KEY = "muchu-garden";
const NONE: Pot = { color: -1, stage: 0, last: "" };
const START: Rec = { v: 1, pots: Array.from({ length: 6 }, () => NONE), pressed: [], days: [], streak: { n: 0, run: 0 }, total: 0, free: 2, clover: { n: 0, day: "", dry: 0 } };
let rec: Rec = START;
let loaded = false;
const subs = new Set<() => void>();

/* 日づけ（"YYYY-MM-DD"）。日の数は UTC の暦で数える（夏時間などでずれない） */
const dayNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(dayNum(v));
const plusDays = (d: string, n: number) => new Date((dayNum(d) + n) * 86_400_000).toISOString().slice(0, 10);
const planted = (p: Pot) => p.color >= 0;
const inBloom = (p: Pot) => planted(p) && p.stage >= BLOOM;

/** 知らない形・こわれた記録は、分かる所だけ使う */
function clean(v: unknown): Rec {
  if (!v || typeof v !== "object") return START;
  const obj = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const int = (x: unknown, max = 99_999, or = 0) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= max ? x : or);
  const dayOr = (x: unknown) => (isDay(x) ? x : "");
  const o = obj(v);
  const [s, c] = [obj(o.streak), obj(o.clover)];
  const pots = START.pots.map((_, i): Pot => {
    const p = obj(list(o.pots)[i]);
    return int(p.color, 7, -1) < 0 ? NONE : { color: int(p.color, 7), stage: int(p.stage, BLOOM), last: dayOr(p.last) };
  });
  const pressed = list(o.pressed).flatMap((x): Pressed[] => {
    const { color, day } = obj(x);
    return isDay(day) && int(color, 7, -1) >= 0 ? [{ color: int(color, 7), day }] : [];
  });
  const days = list(o.days).filter(isDay).slice(-60);
  const total = Math.max(pressed.length + pots.filter(inBloom).length, int(o.total));
  return { v: 1, pots, pressed: pressed.slice(-MAX_PRESSED), days, streak: { n: Math.max(days.length, int(s.n)), run: int(s.run) }, total, free: int(o.free, 99), clover: { n: int(c.n), day: dayOr(c.day), dry: int(c.dry) } };
}
function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? clean(JSON.parse(raw)) : START;
  } catch {
    return START;
  }
}
function getRec(): Rec {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    rec = load();
  }
  return rec;
}
function saveRec(next: Rec) {
  rec = next;
  loaded = true;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは育てられる */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) {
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
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、はじめの形） */
const useRec = () => useSyncExternalStore(subscribe, getRec, () => START);

/* ───── 育つ決まり ───── */

const put = (pots: readonly Pot[], i: number, p: Pot) => pots.map((x, k) => (k === i ? p : x));
/** たねを どこから（free もっている たね・coin コイン・gift しろから・null 足りない） */
const seedFrom = (r: Rec, coins: number) => (r.free > 0 ? "free" : coins >= PRICE ? "coin" : r.pots.some(planted) ? null : "gift");

const rnd = () => Math.random();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
/** 手元で確かめるときだけ：四つ葉を かならず出す・出さない */
let forced: boolean | null = null;
const luckyDay = (nth: number) => forced ?? (nth >= CLOVER_SURE || rnd() < 1 / CLOVER_ODDS);

/** その日の水やり（todo：水を もらう鉢・blooms：咲く鉢・first：その日はじめて・lucky：四つ葉） */
function watered(r: Rec, day: string) {
  const todo = r.pots.flatMap((p, i) => (planted(p) && p.last !== day ? [i] : []));
  const blooms = todo.filter((i) => r.pots[i].stage === BLOOM - 1);
  const first = todo.length > 0 && !r.days.includes(day);
  const lucky = first && luckyDay(r.clover.dry + 1);
  const next: Rec = { ...r, pots: r.pots.map((p, i) => (todo.includes(i) ? { ...p, stage: Math.min(BLOOM, p.stage + 1), last: day } : p)), total: r.total + blooms.length };
  if (first) {
    next.days = [...r.days, day].slice(-60);
    next.streak = { n: r.streak.n + 1, run: r.days[r.days.length - 1] === plusDays(day, -1) ? r.streak.run + 1 : 1 };
    next.clover = lucky ? { n: r.clover.n + 1, day, dry: 0 } : { ...r.clover, dry: r.clover.dry + 1 };
  }
  return { next, todo, blooms, first, lucky };
}

/** 手元（next dev）で確かめるときだけ：grow は鉢 i（0〜5）を その色・回数に、clover は四つ葉を true かならず・false 出さない・null ふつう、skip は n 日 たったことに */
const DEV =
  process.env.NODE_ENV === "production"
    ? null
    : {
        get: getRec,
        set: (v: unknown) => saveRec(clean(v)),
        reset: () => saveRec(START),
        grow: (i: number, color: number, stage: number) => saveRec({ ...getRec(), pots: put(getRec().pots, i, { color, stage, last: "" }) }),
        clover: (v: boolean | null) => void (forced = v),
        skip: (n = 1) => {
          const r = getRec();
          const back = (d: string) => (d ? plusDays(d, -n) : "");
          saveRec({ ...r, pots: r.pots.map((p) => ({ ...p, last: back(p.last) })), days: r.days.map(back), clover: { ...r.clover, day: back(r.clover.day) } });
        },
      };

/* ───── 小さな道具・ことば ───── */

const clock = () => performance.now();
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0 からの半音）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const cost = (n: number) => `${n}\u00a0コイン`;
const left = (p: Pot) => `あと ${BLOOM - p.stage}\u00a0回`;
const potNo = (i: number) => `${i + 1}\u00a0ばんの 鉢`;
/** "2026-12-08" → "2026 年 12 月 8 日" */
const dateText = (d: string) => `${d.slice(0, 4)}\u00a0年 ${Number(d.slice(5, 7))}\u00a0月 ${Number(d.slice(8, 10))}\u00a0日`;
function potLabel(p: Pot, i: number, day: string) {
  if (!planted(p)) return `${potNo(i)}：あいています（たねを うえられます）`;
  if (inBloom(p)) return `${potNo(i)}：${nameOf(p.color)}が 咲いています`;
  return `${potNo(i)}：${nameOf(p.color)}の ${STAGES[p.stage]}、${left(p)}${p.last === day ? "、きょうの 水やり ずみ" : ""}`;
}
/** しろの ことば（なにも していないとき） */
function usual(r: Rec, day: string) {
  if (!r.pots.some(planted)) return "たねを うえよう！";
  if (r.pots.every((p) => !planted(p) || p.last === day)) return r.pots.some(inBloom) ? "きれいだね！" : "また あした！";
  const last = r.days[r.days.length - 1];
  return day && last && dayNum(day) - dayNum(last) > 1 ? "おかえり！" : "水を やろう！";
}
/** 水やりの下の 1 行（つぎに なにが おきるか） */
function coming(pots: readonly Pot[]) {
  const grow = pots.filter((p) => planted(p) && !inBloom(p)).sort((a, b) => b.stage - a.stage)[0] as Pot | undefined;
  if (grow) return [`${left(grow)}で、`, `${nameOf(grow.color)}が 咲くよ`];
  const n = pots.filter(inBloom).length;
  return n ? [`花が ${n}\u00a0つ `, "咲いているよ"] : ["鉢を えらんで、", "たねを うえてね"];
}
/** はじめに えらんでおく鉢：いちばん育っている鉢（なければ 1 ばん） */
const bestPot = (pots: readonly Pot[]) => pots.reduce((b, p, i) => (planted(p) && (!planted(pots[b]) || p.stage > pots[b].stage) ? i : b), 0);
/** まとまりごとに折り返す文（おわりが空白なら、まとまりのあいだに空白） */
const Keep = ({ text }: { text: readonly string[] }) => text.flatMap((t) => [<span key={t} className="keep">{t.trimEnd()}</span>, t.endsWith(" ") ? " " : ""]);

/* ───── しおりの画像（canvas。810 × 1620。ほかの「画像で保存」と同じ 8 色のふち） ───── */

async function bookmark({ color, day }: Pressed, font: string): Promise<Blob> {
  const [W, H, T, CELL, MID] = [810, 1620, 18, 34, 405];
  const [head, name, date, motto, foot] = ["押し花しおり", nameOf(color), day.replace(/-/g, "."), "同じ白から、それぞれの色へ。", "エンカレ夢中万博　しろの花だん"];
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, head + name + date + motto + foot), wait(1500)]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const x = cv.getContext("2d");
  if (!x) throw new Error("no canvas");
  const box = (c: string, l: number, t: number, w: number, h: number) => {
    x.fillStyle = c;
    x.fillRect(l, t, w, h);
  };
  const draw = (list: Paths, l: number, t: number, cell: number) => {
    x.setTransform(cell, 0, 0, cell, l, t);
    for (const p of list) {
      x.fillStyle = p.fill;
      x.fill(new Path2D(p.d));
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
  };
  const text = (s: string, cy: number, size: number, c: string) => {
    x.font = `${size}px ${font}`;
    const w = x.measureText(s).width;
    if (w > W - 120) x.font = `${Math.floor((size * (W - 120)) / w)}px ${font}`;
    Object.assign(x, { textAlign: "center", textBaseline: "middle", fillStyle: c });
    x.fillText(s, MID, cy);
  };
  box("#fffdf6", 0, 0, W, H);
  for (let i = 0; i * T < W; i++) for (const [k, t] of [[i, 0], [i + 4, H - T]]) box(DYES[k % 8], i * T, t, T, T);
  for (let j = 1; (j + 1) * T <= H; j++) for (const [k, l] of [[j + 2, 0], [j + 6, W - T]]) box(DYES[k % 8], l, j * T, T, T);
  // 穴と、花の色の ひも
  box("#1f2547", MID - 42, 78, 84, 84);
  box("#e8ecf5", MID - 30, 90, 60, 60);
  for (const l of [MID - 46, MID + 6]) box(DYES[color], l, T, 40, 104);
  box(SHADES[color], MID - 6, T, 12, 104);
  box(SHADES[color], MID - 30, T + 104, 60, 16);
  // 花を はさんだ所（花の色の うすい紙・点線のふち）
  x.globalAlpha = 0.42;
  box(TINTS[color], 70, 262, W - 140, 830);
  x.globalAlpha = 1;
  Object.assign(x, { strokeStyle: DYES[color], lineWidth: 6 });
  x.setLineDash([18, 14]);
  x.strokeRect(70, 262, W - 140, 830);
  for (const p of [paint(`body${BLOOM}`, color, BODY[BLOOM]), paint(`top${BLOOM}`, color, [topOf(BLOOM, color)])]) draw(p, MID - 10.5 * CELL, 306, CELL);
  const kid = figureOf(getCloset());
  draw([...kid.under, ...kid.over], MID - 66, 1426, 7);
  text(head, 212, 46, "#434a74");
  text(name, 1168, 92, "#1f2547");
  text(date, 1262, 52, "#4c3ec9");
  text(motto, 1338, 38, "#1f2547");
  text(foot, 1578, 28, "#434a74");
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
  cv.width = cv.height = 0;
  if (!blob) throw new Error("no image");
  return blob;
}

/* ───── 押し花ノート ───── */

function Notebook({ list, clovers }: { list: readonly Pressed[]; clovers: number }) {
  const headRef = useRef<HTMLHeadingElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  /** 見ている しおり（まい数が かわったら、いちばん新しいもの） */
  const [at, setAt] = useState({ len: -1, k: 0 });
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const len = list.length;
  const k = at.len === len ? at.k : len - 1;
  const now = list[k] as Pressed | undefined;
  const have = new Set(list.map((p) => p.color));
  const order = list.map((_, i) => len - 1 - i).slice(0, all ? len : SHOW);

  /** 保存（しろのおきがえと同じ：スマホは「共有」から → できなければ画像を大きく見せて長押し。パソコンはファイル） */
  const save = async () => {
    if (busy || !now) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const h = headRef.current;
      const blob = await bookmark(now, (h ? getComputedStyle(h).fontFamily : "") || "sans-serif");
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろの花だん" });
          return setSaid("しおりを、共有の画面に出しました。");
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      if (touch) {
        setPreview(url);
        return setSaid("しおりを出しました。長押しして保存してください。");
      }
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.35, [0, 7, 12], 0.08);
      setSaid(`しおりを保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };
  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };

  return (
    <div className="hs-gd-book">
      <div className="hs-gd-bookhead">
        <h3 ref={headRef} className="hs-gd-h3">押し花ノート</h3>
        <p className="hs-gd-count">{`${len}\u00a0まい・${have.size}\u00a0/\u00a08\u00a0色${have.size === 8 ? "　ぜんぶ そろった！" : ""}`}</p>
        <ul className="hs-gd-dots" aria-label="あつめた色">
          {DYES.map((c, i) => (
            <li key={c} className={have.has(i) ? "is-on" : undefined}>
              <Flower color={i} size={26} />
              <span className="sr-only">{`${DYE_NAMES[i]}：${have.has(i) ? nameOf(i) : "これから"}`}</span>
            </li>
          ))}
        </ul>
        {clovers > 0 && (
          <p className="hs-gd-count"><Clover size={22} />{`四つ葉 ${clovers}\u00a0こ`}</p>
        )}
      </div>
      {now ? (
        <div className="hs-gd-pages">
          <div key={`${len}-${k}`} className="hs-gd-now">
            <Shiori color={now.color} size={92} />
            <div>
              <p className="hs-gd-name"><Keep text={FLOWERS[now.color].name.split("|")} /></p>
              <p className="hs-gd-date"><Keep text={[dateText(now.day), `（${DYE_NAMES[now.color]}）`]} /></p>
              <button ref={saveRef} type="button" className="hm-btn hm-btn--main" aria-busy={busy} onClick={() => void save()}><span><Keep text={busy ? ["つくって", "います…"] : ["しおりを ", "保存"]} /></span></button>
            </div>
          </div>
          <ul className="hs-gd-list" aria-label={`押し花 ${len}\u00a0まい（新しい順）`}>
            {order.map((i) => (
              <li key={i}>
                <button type="button" className="hs-gd-mark" aria-pressed={i === k} aria-label={`${nameOf(list[i].color)}の しおり（${DYE_NAMES[list[i].color]}・${dateText(list[i].day)}）`} onClick={() => setAt({ len, k: i })}>
                  <Shiori color={list[i].color} size={40} />
                </button>
              </li>
            ))}
          </ul>
          {len > SHOW && (
            <button type="button" className="hs-gd-chip" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "新しいものだけ" : `ぜんぶ 見る（${len}\u00a0まい）`}
            </button>
          )}
        </div>
      ) : (
        <p className="hs-gd-empty"><Keep text={["花が 咲いたら つんで、", "しおりにして ここに はさもう。"]} /></p>
      )}
      <p className="hs-gd-said" aria-live="polite">{said}</p>
      <p className="hs-gd-fact"><Keep text={["あの日の ", "押し花しおりづくりは、", "生徒が育てた花で、", "自分だけのしおり。"]} /></p>

      {preview && (
        <div
          className="hs-gd-preview"
          role="dialog"
          aria-modal="true"
          aria-label="保存する しおり"
          onKeyDown={(e) => {
            if (e.key === "Escape") closePreview();
            // Tab は、窓の中のボタン（1 つ）だけ
            if (e.key === "Tab") e.preventDefault();
          }}
        >
          <div className="hs-gd-preview-in">
            {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
            <img src={preview} alt={now ? `${nameOf(now.color)}の 押し花しおり` : ""} />
            <p><Keep text={["画像を長押しして、", "「写真に保存」などを選んでください。"]} /></p>
            <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>とじる</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───── 画面 ───── */

/** 水やりの動き（before：水が かかっているあいだ見せる 前の鉢・pop：のびた鉢・conf：紙ふぶきの色・lucky：四つ葉が出た） */
type Fx = { id: number; before: readonly Pot[] | null; pop: readonly number[]; conf: readonly number[]; lucky: boolean };
/** 水の動きのあとに すること（とちゅうで ページを離れたときも、する） */
type Bag = { t: number; run: (() => void) | null };
function flush(b: Bag) {
  window.clearTimeout(b.t);
  const f = b.run;
  b.run = null;
  f?.();
}

export function SecretGarden() {
  const day = useDay();
  const r = useRec();
  const coins = useCoins();
  const yardRef = useRef<HTMLDivElement>(null);
  const waterRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bag = useRef<Bag>({ t: 0, run: null });
  /** さいごに、キーボードで押したか（指・マウスなら、フォーカスを動かさない） */
  const byKey = useRef(false);
  /** 鉢の札の中身を 入れかえた時刻（すばやく 2 回押したとき、入れかわったボタンまで押さないように） */
  const swapped = useRef(-9999);
  /** えらんだ鉢（えらぶ前は bestPot） */
  const [sel, setSel] = useState<number | null>(null);
  const [fx, setFx] = useState<Fx>({ id: 0, before: null, pop: [], conf: [], lucky: false });
  /** しろの ことば（その日のあいだ。n が変わるたびに、はねる） */
  const [say, setSay] = useState({ n: 0, day: "", text: "" });
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const b = bag.current;
    const go = () => flush(b);
    window.addEventListener("pagehide", go);
    return () => {
      window.removeEventListener("pagehide", go);
      go();
    };
  }, []);
  // 手元（next dev）で確かめるときだけ
  useEffect(() => {
    if (!DEV) return;
    const w = window as unknown as { __muchuGarden?: unknown };
    w.__muchuGarden = DEV;
    return () => {
      delete w.__muchuGarden;
    };
  }, []);

  const pots = fx.before ?? r.pots;
  const i = sel ?? bestPot(pots);
  const pot = pots[i];
  const raining = fx.before !== null;
  /** きょうの四つ葉は、水の動きのあとに出す */
  const hidden = raining && fx.lucky;
  const anyPot = r.pots.some(planted);
  const thirsty = !!day && r.pots.some((p) => planted(p) && p.last !== day);
  const done = !!day && r.days.includes(day);
  const from = seedFrom(r, coins);

  const speak = (text: string) => setSay((s) => ({ n: s.n + 1, day: todayKey(), text }));
  const focusSoon = (get: () => HTMLElement | null | undefined) => {
    if (byKey.current) requestAnimationFrame(() => get()?.focus());
  };
  const potButton = () => yardRef.current?.querySelectorAll("button")[i];
  /** 見える所まで（見えていれば、動かさない） */
  const show = (get: () => HTMLElement | null) => requestAnimationFrame(() => get()?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }));

  /* ── 水を やる ── */

  const water = () => {
    primeAudio();
    const was = getRec();
    const { next, todo, blooms, first, lucky } = watered(was, todayKey());
    if (!todo.length) {
      if (bag.current.run) return;
      ring("pop", 0.3, [2]);
      speak(anyPot ? "もう おなか いっぱい" : "たねを うえよう！");
      return setMsg(anyPot ? "きょうの 水やりは、ずんでいます" : "たねを うえると、水を やれます");
    }
    flush(bag.current);
    // 記録とコインは、すぐに（とちゅうで閉じても、なくならない）。知らせ・ひみつは、水の動きのあと
    saveRec(next);
    addCoins(blooms.length * BLOOM_COIN + (lucky ? CLOVER_COIN : 0));
    if (first) track("garden");
    const colors = blooms.map((k) => was.pots[k].color);
    const cheer = blooms.length > 1 ? `花が ${blooms.length}\u00a0つ 咲いた！` : blooms.length ? `${nameOf(colors[0])}が 咲いた！` : "";
    setMsg(`${todo.length}\u00a0つの 鉢に 水を やりました。${colors.map((c) => `${nameOf(c)}が 咲きました。`).join("")}${lucky ? "四つ葉のクローバーを 見つけました。" : ""}`);
    const after = () => {
      setFx((f) => ({ id: f.id + 1, before: null, pop: todo, conf: still() ? [] : colors, lucky }));
      speak(lucky ? "四つ葉だ！" : cheer || pick(["すくすく！", "ぐんぐん！", "げんき！"]));
      if (cheer) {
        setSel(blooms[0]);
        ring("bell", 0.32, [0, 4, 7, 12].map((n) => SCALE[colors[0]] + n), 0.1);
        emit({ type: "toast", title: cheer, sub: `コイン +${blooms.length * BLOOM_COIN}`, color: DYES[colors[0]] });
      } else ring("box", 0.34, [12, 16, 19], 0.09);
      if (lucky) {
        ring("chip", 0.34, [19, 24, 28, 31], 0.08, 0.35);
        emit({ type: "toast", title: "四つ葉の クローバー！", sub: `コイン +${CLOVER_COIN}`, color: "#5fbe85" });
        unlock("clover");
      }
      if (next.total >= 3) unlock("garden");
    };
    show(() => yardRef.current);
    if (still()) return after();
    setFx((f) => ({ id: f.id + 1, before: was.pots, pop: [], conf: [], lucky }));
    speak("それっ！");
    ring("swish", 0.3, [0]);
    ring("pop", 0.24, [16, 12, 19, 14, 21, 17, 12, 19], 0.1, 0.08);
    Object.assign(bag.current, { run: after, t: window.setTimeout(() => flush(bag.current), RAIN_MS) });
  };

  /* ── えらぶ・うえる・もどす・つむ ── */

  const choose = (k: number) => {
    primeAudio();
    setSel(k);
    ring("pop", 0.22, [0]);
    // たねを えらぶ所・［つんで］が、見える所まで
    if (!planted(r.pots[k]) || inBloom(r.pots[k])) show(() => panelRef.current);
  };
  /** えらんだ鉢を かえる */
  const change = (next: Rec, p: Pot, text: string) => {
    saveRec({ ...next, pots: put(next.pots, i, p) });
    swapped.current = clock();
    setSel(i);
    setMsg(text);
  };

  const plant = (color: number) => {
    primeAudio();
    const was = getRec();
    if (planted(was.pots[i])) return;
    const how = seedFrom(was, getSaved().coins);
    if (!how || (how === "coin" && !spendCoins(PRICE))) {
      ring("pop", 0.3, [-3]);
      return setMsg(`たねは 1\u00a0つ ${cost(PRICE)}です。いまは ${cost(getSaved().coins)}です`);
    }
    change({ ...was, free: was.free - (how === "free" ? 1 : 0) }, { color, stage: 0, last: "" }, `${potNo(i)}に、${nameOf(color)}の たねを うえました`);
    setFx((f) => ({ ...f, id: f.id + 1, pop: [i], conf: [], lucky: false }));
    speak("水を やろう！");
    ring("pluck", 0.5, [SCALE[color] - 12]);
    ring("box", 0.4, [SCALE[color]], 0, 0.12);
    focusSoon(() => waterRef.current);
  };

  const unplant = () => {
    primeAudio();
    const was = getRec();
    const p = was.pots[i];
    if (!planted(p) || p.stage > 0 || p.last) return;
    change({ ...was, free: was.free + 1 }, NONE, "たねを もどしました");
    ring("pop", 0.35, [4]);
    focusSoon(potButton);
  };

  const gather = () => {
    primeAudio();
    const was = getRec();
    const { color } = was.pots[i];
    if (!inBloom(was.pots[i])) return;
    change({ ...was, pressed: [...was.pressed, { color, day: todayKey() }].slice(-MAX_PRESSED) }, NONE, `${nameOf(color)}を つんで、押し花ノートに はさみました`);
    speak("しおりに したよ");
    ring("swish", 0.35, [0]);
    ring("box", 0.36, [0, 4, 12].map((n) => SCALE[color] + n), 0.1, 0.14);
    emit({ type: "toast", title: `${nameOf(color)}の 押し花が できた！`, sub: "下の「押し花ノート」で 見られます", color: DYES[color] });
    focusSoon(potButton);
  };

  return (
    <section className="hm-sec hs-gd" aria-labelledby="hs-gd-h">
      <div className="hm-wrap">
        <h2 id="hs-gd-h" className="hm-h2 px-title">
          しろの花だん
        </h2>
        <p className="hm-lead"><Keep text={["1\u00a0日 1\u00a0回 水を やると、", "5\u00a0回で 花が 咲くよ。", "お休みしても、かれないよ。"]} /></p>

        <div className="hs-gd-game" onClickCapture={(e) => void (byKey.current = e.detail === 0)}>
          <div ref={yardRef} className={raining ? "hs-gd-yard is-rain" : "hs-gd-yard"}>
            <div className="hs-gd-top" aria-hidden="true">
              <span key={say.n} className={say.n ? "hs-gd-kid is-hop" : "hs-gd-kid"}><DressedShiro size={54} /></span>
              {!!day && r.clover.day === day && !hidden && (
                <span key={`c${fx.id}`} className={fx.lucky ? "hs-gd-clover is-new" : "hs-gd-clover"}>
                  <Clover size={33} />
                  {fx.lucky && [0, 1, 2].map((q) => <Sprite key={q} name="sparkle" size={15} className={`hs-gd-sp s${q}`} />)}
                </span>
              )}
              <span className="hs-gd-can"><Can size={54} /></span>
              <span className="hs-gd-say">{say.text && say.day === day ? say.text : usual(r, day)}</span>
            </div>
            <ul className="hs-gd-pots" aria-label={"6\u00a0つの 鉢"}>
              {pots.map((p, k) => {
                const wet = !!day && p.last === day;
                const thirst = !!day && planted(p) && !wet;
                return (
                  <li key={k} style={{ "--i": k } as CSSProperties}>
                    <button type="button" className={inBloom(p) ? "hs-gd-pot is-bloom" : "hs-gd-pot"} aria-pressed={k === i} aria-controls="hs-gd-panel" aria-label={potLabel(p, k, day)} onClick={() => choose(k)}>
                      <svg className="hs-gd-plant" viewBox="0 0 21 33" shapeRendering="crispEdges" aria-hidden="true">
                        <PathList paths={paint(planted(p) ? `pot${p.stage}${wet}` : "pot", Math.max(0, p.color), potOf(planted(p) ? p.stage : -1, wet))} />
                        {planted(p) && (
                          <g key={`${p.color}${p.stage}`} className={fx.pop.includes(k) ? "hs-gd-grow" : undefined}><Grown stage={p.stage} color={p.color} /></g>
                        )}
                      </svg>
                      {!planted(p) && <span className="hs-gd-plus">＋</span>}
                      {inBloom(p) && <Sprite name="sparkle" size={15} className="hs-gd-tw" />}
                      {thirst &&
                        (raining ? (
                          <span className="hs-gd-rain">{[0, 1, 2, 3, 4].map((q) => <i key={q} style={{ "--q": q } as CSSProperties} />)}</span>
                        ) : (
                          <span className="hs-gd-want"><Dots paths={DROP} w={5} h={6} size={15} /></span>
                        ))}
                      <span className="hs-gd-tag">{!planted(p) ? "うえる" : inBloom(p) ? "さいた！" : left(p)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {pots.filter(inBloom).length > 2 && (
              <span className="hs-gd-cho" aria-hidden="true"><Dots paths={CHO} w={9} h={6} size={36} /></span>
            )}
            {fx.conf.length > 0 && (
              <span key={`f${fx.id}`} className="hs-gd-conf" aria-hidden="true">
                {Array.from({ length: 32 }, (_, q) => (
                  <i key={q} style={{ left: `${(q * 61 + 7) % 100}%`, background: q % 5 === 4 ? "#ffffff" : DYES[fx.conf[q % fx.conf.length]], animationDelay: `${(q % 8) * 80}ms`, animationDuration: `${1500 + (q % 5) * 200}ms`, "--s": `${(q % 2 ? 1 : -1) * (6 + (q % 4) * 5)}px` } as CSSProperties} />
                ))}
              </span>
            )}
          </div>

          <div className="hs-gd-side">
            <div className="hs-gd-card">
              <p className="hs-gd-chips">
                <span>{done ? `水やり ${r.streak.n}\u00a0日め` : r.streak.n ? `水やり これまで ${r.streak.n}\u00a0日` : "きょうから はじめよう"}</span>
                {done && r.streak.run > 1 && <span>{`${r.streak.run}\u00a0日 つづけて！`}</span>}
                <span>夢中コイン <b key={coins}>{coins}</b></span>
              </p>
              <button ref={waterRef} type="button" className={`hm-btn hs-gd-go ${thirsty ? "hm-btn--main" : anyPot ? "is-done" : ""}`} aria-disabled={!thirsty || undefined} onClick={water}>
                <Can size={36} />
                <span><Keep text={anyPot && !thirsty ? ["きょうの ", "水やり ずみ"] : ["水を ", "やる"]} /></span>
              </button>
              <p className="hs-gd-next"><Keep text={coming(pots)} /></p>
            </div>

            <div id="hs-gd-panel" ref={panelRef} className="hs-gd-card" role="group" aria-labelledby="hs-gd-ph" onClickCapture={(e) => void (clock() - swapped.current < 450 && e.stopPropagation())}>
              <h3 id="hs-gd-ph" className="hs-gd-h3"><Keep text={planted(pot) ? [`${potNo(i)}：`, inBloom(pot) ? `${nameOf(pot.color)}が 咲いた！` : nameOf(pot.color)] : [`${potNo(i)}に、`, "どれを うえる？"]} /></h3>
              {!planted(pot) ? (
                <>
                  <p className="hs-gd-note"><Keep text={from === "free" ? [`もっている たね：${r.free}\u00a0こ`] : from === "gift" ? ["しろからの プレゼント：", "たね 1\u00a0こ"] : [`たね 1\u00a0つ ${cost(PRICE)}`, `（いま ${cost(coins)}）`, ...(from ? [] : ["　ほかの 遊びで たまるよ"])]} /></p>
                  <ul className="hs-gd-seeds" aria-label="たね">
                    {FLOWERS.map((f, c) => (
                      <li key={f.name}>
                        <button type="button" className="hs-gd-seed" style={{ "--c": DYES[c] } as CSSProperties} aria-disabled={!from || undefined} onClick={() => plant(c)}>
                          <Flower color={c} size={45} />
                          <span><Keep text={f.name.split("|")} /><span className="sr-only">{`の たね（${DYE_NAMES[c]}）`}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <ol className="hs-gd-path" aria-hidden="true">
                    {STAGES.map((name, s) => (
                      <li key={name} className={s === pot.stage ? "is-now" : s > pot.stage ? "is-next" : undefined}>
                        <svg viewBox="0 0 21 23" shapeRendering="crispEdges"><Grown stage={s} color={pot.color} /></svg>
                      </li>
                    ))}
                  </ol>
                  {inBloom(pot) ? (
                    <>
                      <button type="button" className="hm-btn hm-btn--main hs-gd-go" onClick={gather}>
                        <span><Keep text={["つんで ", "押し花に"]} /></span>
                      </button>
                      <p className="hs-gd-note"><Keep text={["鉢の バンダナが ", `${DYE_NAMES[pot.color]}に そまったよ。`]} /><br /><Keep text={["そのまま ", "かざっても いいよ"]} /></p>
                    </>
                  ) : (
                    <p className="hs-gd-now2"><Keep text={[`いまは「${STAGES[pot.stage]}」。`, `${left(pot)}で 咲くよ`]} /></p>
                  )}
                  {pot.stage === 0 && !pot.last && !raining && <button type="button" className="hs-gd-chip" onClick={unplant}>たねを もどす</button>}
                </>
              )}
            </div>
          </div>
        </div>

        <Notebook list={r.pressed} clovers={r.clover.n - (hidden ? 1 : 0)} />

        <div className="hs-gd-bar"><SoundSwitch /></div>
        <p className="sr-only" aria-live="polite">{msg}</p>
      </div>
    </section>
  );
}
