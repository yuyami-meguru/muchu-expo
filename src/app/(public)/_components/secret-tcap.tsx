"use client";

/*
 * v0.41.0（2026-12-01 ユーザー「11 周目も足す」）：未来へのタイムカプセル。
 * いまの気もちを、決まったことばから選んでカプセルにつめ、土にうめる。ひらく日（その端末の日づけ）になったら、ほりだして手紙を読む。
 * - つめるもの（1 画面に 1 つずつ、4 つの手順）：未来の自分へのことば（12 こから 1〜2 こ）→ いまの夢中（12 こから 1 つ。ドット絵つき）
 *   → カプセルの色（白いバンダナの 8 色）と、いっしょに入れる小物（ドット絵 8 こから 1 つ）→ ひらく日（1 週間後・1 か月後・1 周年の日 11/28）
 *   自由に字を打てる欄は作らない（決まったことばから選ぶだけ）。えらぶたびに、カプセルがはねて、中に入ったものがのぞく
 * - ［うめる］：ふたがしまって、ふう（テープとはんこ）→ 畑の穴に入って、土がかぶさり、色の旗が立つ（ドット絵）。
 *   うめておけるのは 3 こまで。うまっているあいだは「ひらく日・あと N 日」だけ（中は見られない）。［ほりだして やめる］は、たしかめてから消す
 * - ひらく日になると「タイムカプセルが ひらけます！」→［ひらく］：スコップでほりだして、ふたが開いて、手紙が出る（オルゴール）。
 *   手紙は「2026 年 12 月 1 日の あなたから」と、つめたものから作る。白いバンダナを入れていたら、カプセルの色にそまって出てくる。
 *   ［画像で保存］は認定証・フォトフレームと同じ流れ（スマホは共有 → だめなら大きく見せて長押し。パソコンはファイル）。ひらいたものは「ひらいた カプセル」に残る
 * - 記録は、この端末の localStorage（muchu-tcap）にだけ。どこにも送らない。日づけは "YYYY-MM-DD"（todayKey。手元だけ ?hsDay= で、ひらく日を試せる）
 * - はじめてうめたとき、ひみつ「未来への白紙」（tcap）。きょうのおねがいは無し（毎日くり返す遊びではないので）
 * - 音（「音を出す」の人だけ）：つめるときのポン・ふたとはんこ・うめるときの土の音と鐘・ひらくときのオルゴール（8 色の音＝ドレミファソラシド）
 * - 動きを減らす設定では、うめる・ほりだす・ひらく動きを飛ばして、できあがりの形をすぐ出す
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from "react";
import { Pixels, Sprite, SPRITES, type SpriteName } from "@/components/pixel/sprites";
import { useDay } from "./secret-mission";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, todayKey, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-tcap.css";

type Rows = readonly string[];
type Art = SpriteName | Rows;
type When = "week" | "month" | "year";
/** 1 このカプセル。slot は畑の場所（0〜2）。opened は、ひらいた日 */
type Cap = { id: string; slot: number; made: string; open: string; when: When; words: string[]; muchu: string; color: number; item: string; opened?: string };
type Rec = { v: 1; caps: Cap[] };

/* ───── ドット絵（1 文字 = 1 マス。色の文字は sprites.tsx の PAL と同じ。c は style の color） ───── */

/** カプセルのふた（白から、えらんだ色に。いちばん下の行は、からだの口と重なる）。カプセルは 14 × 19 マス：ふた 0〜6 行・からだ 6〜18 行 */
const LID: Rows = [
  "....kkkkkk....",
  "..kkcwcccckk..",
  ".kcwcccccccck.",
  "kcwcccccccccck",
  "kcwcccccccccck",
  "kcccccccccccck",
  "kkkkkkkkkkkkkk",
];
/** カプセルのからだ（銀色） */
const BODY: Rows = [
  "kkkkkkkkkkkkkk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  "kwlllllllllmmk",
  ".kwllllllllmk.",
  "..kkwllllmkk..",
  "....kkkkkk....",
];
/** ふう（ふたとからだのつなぎ目にはるテープと、赤いはんこ）。4〜8 行に重ねる */
const SEAL: Rows = [
  ".....kkkk.....",
  "kkkkkrrrrkkkkk",
  "kyyykrwwrkyyyk",
  "kkkkkrrrrkkkkk",
  ".....kkkk.....",
];
/** 目じるしの旗（c がカプセルの色） */
const FLAG: Rows = ["kk......", "kckk....", "kccckk..", "kcccccck", "kccckk..", "kckk....", "kk......", "k.......", "k.......", "k.......", "k......."];
/** うめた所の土の山 */
const MOUND: Rows = [
  ".......kkkkkk.......",
  "....kkkTTtTTTkkk....",
  "..kkTTTtTTTTtTTTkk..",
  ".kTTtTTTTTtTTTTtTTk.",
  "kTTTTTtTTTTTTtTTTTTk",
];
/** 手紙（ふうとう） */
const LETTER: Rows = [
  "kkkkkkkkkkkkkk",
  "kwkwwwwwwwwkwk",
  "kwwkwwwwwwkwwk",
  "kwwwkwwwwkwwwk",
  "kwwwwkrrkwwwwk",
  "kwwwwwrrwwwwwk",
  "kwwwwwwwwwwwwk",
  "kwwwwwwwwwwwwk",
  "kkkkkkkkkkkkkk",
];
/** スコップ（ほりだすとき） */
const SHOVEL: Rows = [
  ".kkkkkk.",
  ".kTttTk.",
  ".kkTtkk.",
  "...kTk..",
  "...kTk..",
  "...kTk..",
  "...kTk..",
  "..kkmkk.",
  ".kmllmmk",
  ".kmwlllk",
  ".kmllllk",
  ".kmllllk",
  "..kmllk.",
  "...kmk..",
  "....k...",
];
const CLOUD: Rows = ["....kkkk........", "..kkwwwwkk.kkk..", ".kwwwwwwwwkwwwk.", "kwwwwwwwwwwwwwwk", ".kkkkkkkkkkkkkk."];
/** 草の上の花（c が花びらの色） */
const FLOWER: Rows = [".c.", "cyc", ".c.", ".G.", "GG.", ".G."];
const FLOWER_COLORS = ["#e2453c", "#f7d03a", "#ee82b4", "#8e7cf0", "#f39a2b"];
/* 夢中のドット絵（sprites.tsx に無いもの） */
const HAMMER: Rows = [
  "..kkkkkkkk....",
  ".kmllllllmk...",
  "kmlwwllllllkk.",
  "kmllllllllllk.",
  ".kmmmmmmmmmk..",
  "..kkkkTTkkk...",
  "......kTtk....",
  "......kTtk....",
  "......kTtk....",
  "......kTtk....",
  "......kTtk....",
  "......kTtk....",
  "......kkkk....",
];
const ONIGIRI: Rows = [
  "......kk......",
  ".....kwwk.....",
  "....kwwwlk....",
  "...kwwwwwlk...",
  "..kwwwwwwwlk..",
  ".kwwwwwwwwwlk.",
  ".kwwwkkkkwwlk.",
  "kwwwwkddkwwwlk",
  "kwwwwkddkwwwlk",
  "kwwwwkddkwwllk",
  ".kkkkkkkkkkkk.",
];
const PENCIL: Rows = [
  ".........kkk",
  "........krrk",
  ".......kmmrk",
  "......kyymk.",
  ".....kyyyk..",
  "....kyyyk...",
  "...kyyyk....",
  "..kyyyk.....",
  ".ktyyk......",
  "kttTk.......",
  "kdtk........",
  "kkk.........",
];
const CAT: Rows = [
  ".k..........k.",
  ".kk........kk.",
  ".kok......kok.",
  ".koOkkkkkkOok.",
  "kooOooooooOook",
  "koookooookoook",
  "koookooookoook",
  "kowwwwrrwwwwok",
  "kowwwkwwkwwwok",
  ".kowwwkkwwwok.",
  "..kkkkkkkkkk..",
];

/* ───── えらべるもの（決まったものだけ。id は記録に残すので、かえない） ───── */

/** 未来の自分へのことば（わる口・さびしすぎることばは入れない） */
const WORDS: { id: string; text: string }[] = [
  { id: "genki", text: "未来の わたし、げんきですか？" },
  { id: "muchu", text: "夢中を つづけてる？" },
  { id: "bandana", text: "あの日の 白いバンダナ、おぼえてる？" },
  { id: "hanamaru", text: "いまの 自分に、はなまる！" },
  { id: "yasumi", text: "つかれたら、ひとやすみ。" },
  { id: "hakushi", text: "白紙から、また はじめよう。" },
  { id: "suki", text: "すきなものは、すきなままで いい。" },
  { id: "yukkuri", text: "ゆっくりでも、ちゃんと すすんでるよ。" },
  { id: "iro", text: "あたらしい 色、見つかった？" },
  { id: "warau", text: "だれかと いっしょに わらってる？" },
  { id: "gohan", text: "ごはん、おいしく 食べてる？" },
  { id: "jibun", text: "あなたの 色で、いいんだよ。" },
];
/** いまの夢中 */
const MUCHU: { id: string; name: string; art: Art }[] = [
  { id: "music", name: "音楽", art: "note" },
  { id: "sing", name: "歌", art: "mic" },
  { id: "draw", name: "絵", art: "paint" },
  { id: "photo", name: "写真", art: "camera" },
  { id: "make", name: "ものづくり", art: HAMMER },
  { id: "sport", name: "スポーツ", art: "ball" },
  { id: "dance", name: "ダンス", art: "sneaker" },
  { id: "game", name: "ゲーム", art: "controller" },
  { id: "cook", name: "料理", art: ONIGIRI },
  { id: "study", name: "勉強", art: PENCIL },
  { id: "book", name: "本", art: "book" },
  { id: "animal", name: "生き物", art: CAT },
];
/** カプセルの色（白いバンダナの 8 色。ドレミファソラシドの順） */
const COLORS = [
  { hex: "#e2453c", name: "赤" },
  { hex: "#f39a2b", name: "オレンジ" },
  { hex: "#f7d03a", name: "黄色" },
  { hex: "#5fbe85", name: "緑" },
  { hex: "#7fd0f5", name: "水色" },
  { hex: "#3b5cc4", name: "青" },
  { hex: "#8e7cf0", name: "紫" },
  { hex: "#ee82b4", name: "ピンク" },
];
/** いっしょに入れる小物（白いバンダナは、ひらくと、カプセルの色にそまっている） */
const ITEMS: { id: string; name: string; art: SpriteName }[] = [
  { id: "bandana", name: "白いバンダナ", art: "bandana" },
  { id: "shiro", name: "しろ", art: "shiro" },
  { id: "crown", name: "王冠", art: "crown" },
  { id: "trophy", name: "トロフィー", art: "trophy" },
  { id: "sparkle", name: "キラキラ", art: "sparkle" },
  { id: "hourglass", name: "砂時計", art: "hourglass" },
  { id: "cube", name: "キューブ", art: "cube" },
  { id: "tree", name: "ツリー", art: "tree" },
];
const WHITE = "#ffffff";

/* ───── 記録（localStorage。この端末だけ） ───── */

const KEY = "muchu-tcap";
/** うめておけるカプセルの数 */
const MAX_BURIED = 3;
/** ひらいたカプセルを残す数（新しいものから） */
const MAX_OPENED = 30;
const EMPTY: Rec = { v: 1, caps: [] };
let rec: Rec = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isInt = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max;

function cleanCap(v: unknown): Cap | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !isDay(o.made) || !isDay(o.open)) return null;
  const words = Array.isArray(o.words) ? o.words.filter((w): w is string => typeof w === "string" && WORDS.some((x) => x.id === w)).slice(0, 2) : [];
  const muchu = typeof o.muchu === "string" && MUCHU.some((x) => x.id === o.muchu) ? o.muchu : MUCHU[0].id;
  const item = typeof o.item === "string" && ITEMS.some((x) => x.id === o.item) ? o.item : ITEMS[0].id;
  const when: When = o.when === "week" || o.when === "month" ? o.when : "year";
  const cap: Cap = { id: o.id, slot: isInt(o.slot, MAX_BURIED) ? o.slot : 0, made: o.made, open: o.open, when, words, muchu, color: isInt(o.color, COLORS.length) ? o.color : 0, item };
  if (isDay(o.opened)) cap.opened = o.opened;
  return cap;
}

/** うまっているカプセルの場所がかさならないように（ほかのタブと同時に書いたときなど）。あいていなければ、畑には出さない（3 から先） */
function fixSlots(caps: Cap[]) {
  const used = new Set<number>();
  return caps.map((c) => {
    if (c.opened) return c;
    let s = c.slot;
    if (used.has(s)) {
      s = [0, 1, 2].find((k) => !used.has(k)) ?? MAX_BURIED + used.size;
    }
    used.add(s);
    return s === c.slot ? c : { ...c, slot: s };
  });
}

/** ひらいたカプセルは、新しいものから MAX_OPENED こまで */
function trim(caps: Cap[]) {
  const op = caps.filter((c) => c.opened);
  if (op.length <= MAX_OPENED) return caps;
  const old = new Set(
    [...op]
      .sort((a, b) => ((a.opened ?? "") < (b.opened ?? "") ? -1 : 1))
      .slice(0, op.length - MAX_OPENED)
      .map((c) => c.id),
  );
  return caps.filter((c) => !old.has(c.id));
}

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as { caps?: unknown } | null;
    const caps = Array.isArray(v?.caps) ? v.caps.map(cleanCap).filter((c): c is Cap => !!c) : [];
    return { v: 1, caps: fixSlots(caps) };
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
function setRec(caps: Cap[]) {
  rec = { v: 1, caps: trim(caps) };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは使える */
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

const addCap = (c: Cap) => setRec([...getRec().caps, c]);
const markOpened = (id: string, day: string) => setRec(getRec().caps.map((c) => (c.id === id && !c.opened ? { ...c, opened: day } : c)));
const removeCap = (id: string) => setRec(getRec().caps.filter((c) => c.id !== id));
/** カプセルの id（押したときに呼ぶ） */
const stamp = () => Date.now();

/* ───── 日づけ（"YYYY-MM-DD"。日の数は UTC の暦で数える：夏時間などでずれない） ───── */

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (day: string) => day.split("-").map(Number) as [number, number, number];
const dnum = (day: string) => {
  const [y, m, d] = ymd(day);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};
const keyOf = (n: number) => {
  const t = new Date(n * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
/** 1 か月後（その月にない日は、月の終わり。1/31 → 2/28） */
function plusMonth(day: string) {
  const [y, m, d] = ymd(day);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}
/** 次の 11 月 28 日（夢中万博の日。きょうがその日か、すぎていたら次の年） */
function anniv(day: string) {
  const y = Number(day.slice(0, 4));
  const t = `${y}-11-28`;
  return day < t ? t : `${y + 1}-11-28`;
}
const EVENT_YEAR = 2026;
function openDayOf(when: When, day: string) {
  return when === "week" ? keyOf(dnum(day) + 7) : when === "month" ? plusMonth(day) : anniv(day);
}
/** "2027-11-28" → "2027 年 11 月 28 日"（数と単位のあいだは折り返さない） */
function longDate(day: string) {
  const [y, m, d] = ymd(day);
  return `${y} 年 ${m} 月 ${d} 日`;
}
const daysLeft = (open: string, today: string) => dnum(open) - dnum(today);

/* ───── 音（「音を出す」にした人だけ） ───── */

/** ドレミファソラシド（8 色の音） */
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
const soundOn = () => getSaved().sound;
/** つめたとき（ポン。k で高さをかえる） */
function putSound(k: number) {
  if (!soundOn()) return;
  playNote({ n: 12 + SCALE[((k % 8) + 8) % 8], kind: "pop", v: 0.38 });
}
/** ふたがしまる・はんこ（CSS の hs-tc-close・hs-tc-stamp と同じ時刻） */
function sealSound() {
  if (!soundOn()) return;
  playNote({ n: 7, kind: "chip", v: 0.45 }, undefined, undefined, 0.36);
  playNote({ n: 0, kind: "chip", v: 0.45 }, undefined, undefined, 0.44);
  playNote({ n: 12, kind: "pop", v: 0.5 }, undefined, undefined, 0.72);
}
/** うめる：穴に入る（低い音）→ 土をかける（さらさら）→ 旗が立つ（鐘） */
function burySound() {
  if (!soundOn()) return;
  [-5, -8, -12].forEach((n, k) => playNote({ n, kind: "pluck", v: 0.42 }, undefined, undefined, 0.35 + k * 0.2));
  [1.0, 1.28].forEach((d) => playNote({ n: 0, kind: "swish", v: 0.55 }, undefined, undefined, d));
  [12, 16, 19, 24].forEach((n, k) => playNote({ n, kind: "bell", v: 0.26 }, undefined, undefined, 1.62 + k * 0.07));
}
/** ほりだす：スコップ 2 回（さらさら）→ ポン */
function digSound() {
  if (!soundOn()) return;
  [0.05, 0.65].forEach((d) => playNote({ n: 0, kind: "swish", v: 0.55 }, undefined, undefined, d));
  playNote({ n: 12, kind: "pop", v: 0.5 }, undefined, undefined, 1.25);
}
/** ひらく：8 色の音のオルゴール（ドレミファソラシド）と、カプセルの色の音 */
function musicBox(color: number) {
  if (!soundOn()) return;
  SCALE.forEach((n, k) => playNote({ n: 12 + n, kind: "box", v: 0.34 }, undefined, undefined, 0.2 + k * 0.13));
  const top = 12 + SCALE[color];
  playNote({ n: top, kind: "bell", v: 0.3 }, undefined, undefined, 1.34);
  playNote({ n: top + 12, kind: "box", v: 0.26 }, undefined, undefined, 1.46);
}

/* ───── 動きの長さ（CSS とそろえる） ───── */

/** ふたがしまって、ふうをするまで（作るところ） */
const SEAL_MS = 1150;
/** 穴に入って、土がかぶさり、旗が立つまで（畑） */
const BURY_MS = 2100;
/** スコップでほりだして、カプセルが出てくるまで（畑） */
const DIG_MS = 1700;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/**
 * 動きを飛ばすか（動きを減らす設定・畑の絵を出せない古いブラウザ）。
 * 畑の絵はコンテナの単位（cqw）で描くので、使えないブラウザ（iOS 15 など）では畑を出さず（secret-tcap.css）、札とボタンだけで遊ぶ
 */
const plain = () => reduced() || (typeof CSS !== "undefined" && typeof CSS.supports === "function" && !CSS.supports("width", "1cqw"));

/* ───── 手紙のことば（画面と画像で同じ） ───── */

const PAPER_K = "タイムカプセルの 手紙";
const THEME = "同じ白から、それぞれの色へ。";
const SITE = "エンカレ夢中万博 ひみつのホーム";
const FILE = "muchu-time-capsule.png";

/** 手紙の 1 行（art の絵か、cap ならカプセルの絵。color は c の色） */
type Fact = { art?: Art; cap?: boolean; color?: string; text: string };
function letterOf(cap: Cap) {
  const col = COLORS[cap.color] ?? COLORS[0];
  const mu = MUCHU.find((m) => m.id === cap.muchu) ?? MUCHU[0];
  const it = ITEMS.find((m) => m.id === cap.item) ?? ITEMS[0];
  const days = cap.opened ? dnum(cap.opened) - dnum(cap.made) : 0;
  const facts: Fact[] = [
    { art: mu.art, text: `このころの わたしは、${mu.name}に 夢中でした。` },
    { cap: true, color: col.hex, text: `カプセルの 色は、${col.name}。` },
    it.id === "bandana"
      ? { art: "bandana", color: col.hex, text: `いっしょに いれた 白いバンダナが、${col.name}に そまっていたよ。` }
      : { art: it.art, text: `いっしょに、${it.name}を いれたよ。` },
  ];
  return {
    title: `${longDate(cap.made)}の あなたから`,
    words: cap.words.map((id) => WORDS.find((w) => w.id === id)?.text ?? "").filter(Boolean),
    facts,
    end: days > 0 ? [`${days} 日、土の中で まっていました。`, "ひらいてくれて、ありがとう。"] : ["ひらいてくれて、ありがとう。"],
  };
}

/* ───── 画像（キャンバス）に描く ───── */

/** ドット絵の色（sprites.tsx の PAL と同じ。c はその都度の色） */
const PAL: Record<string, string> = {
  k: "#1f2547",
  w: "#ffffff",
  l: "#c9d3e6",
  m: "#8a93ab",
  d: "#3b3f4f",
  g: "#5fbe85",
  G: "#2f8f57",
  o: "#f39a2b",
  O: "#c76a12",
  r: "#e2453c",
  y: "#f7d03a",
  b: "#3b5cc4",
  B: "#25398a",
  t: "#c99a52",
  T: "#8a5a22",
  p: "#8e7cf0",
  s: "#7fd0f5",
};
const NAVY = "#1f2547";
const PAPER = "#fbfaf6";
const rowsOf = (art: Art): Rows => (typeof art === "string" ? SPRITES[art] : art);
const widthOf = (rows: Rows) => Math.max(...rows.map((r) => r.length));

function drawRows(x: CanvasRenderingContext2D, rows: Rows, left: number, top: number, cell: number, cur = NAVY) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      const col = ch === "c" ? cur : PAL[ch];
      if (ch === "." || !col) continue;
      x.fillStyle = col;
      x.fillRect(left + i * cell, top + j * cell, cell, cell);
    }
  });
}
/** 絵を box の四角に入るように（1 マスは整数の画素で）、まん中に描く */
function drawArt(x: CanvasRenderingContext2D, art: Art, cx: number, cy: number, box: number, cur = NAVY) {
  const rows = rowsOf(art);
  const w = widthOf(rows);
  const cell = Math.max(1, Math.floor(box / Math.max(w, rows.length)));
  drawRows(x, rows, Math.round(cx - (w * cell) / 2), Math.round(cy - (rows.length * cell) / 2), cell, cur);
}
/** 字を、すき間（ふつうの空白）で折って、maxW に入る行にする */
function wrapText(x: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  let cur = "";
  for (const part of text.split(" ")) {
    const t = cur ? `${cur} ${part}` : part;
    if (!cur || x.measureText(t).width <= maxW) cur = t;
    else {
      lines.push(cur);
      cur = part;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * 手紙を 1080 × 1350 の PNG にする。font はドットの字（見出しの font-family）。
 * 日本語の字は何十ものファイルに分かれている → 描く字を渡して、その字のファイルだけ読みこむ（1.5 秒で来なければ、ふつうの字で）
 */
async function drawLetter(font: string, cap: Cap): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  if (!x) return null;
  const L = letterOf(cap);
  const col = (COLORS[cap.color] ?? COLORS[0]).hex;
  const text = [PAPER_K, L.title, ...L.words, ...L.facts.map((f) => f.text), ...L.end, THEME, SITE].join("");
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, text), wait(1500)]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const f = (size: number) => `${size}px ${font}`;
  const cx = W / 2;
  x.textBaseline = "middle";

  // 空と雲
  x.fillStyle = "#bfe4fb";
  x.fillRect(0, 0, W, H);
  drawRows(x, CLOUD, 70, 64, 8);
  drawRows(x, CLOUD, 862, 104, 6);

  // 紙（ドットの影・紺のふち・8 色の帯）
  const PL = 60;
  const PT = 206;
  const PR = W - 60;
  const PB = 1232;
  x.fillStyle = NAVY;
  x.fillRect(PL + 12, PT + 14, PR - PL, PB - PT);
  x.fillRect(PL, PT, PR - PL, PB - PT);
  x.fillStyle = PAPER;
  x.fillRect(PL + 8, PT + 8, PR - PL - 16, PB - PT - 16);
  const bw = (PR - PL - 16) / 8;
  COLORS.forEach((k, i) => {
    x.fillStyle = k.hex;
    x.fillRect(Math.round(PL + 8 + i * bw), PT + 8, Math.ceil(bw), 18);
  });

  // 紙の上に、ひらいたカプセル（ふうとうが出てくる・ふたは横に・キラキラ）
  const cell = 7;
  const bx = cx - 7 * cell;
  const by = PT + 10 - BODY.length * cell;
  drawRows(x, LETTER, cx - 7 * 6, by - 40, 6);
  drawRows(x, BODY, bx, by, cell);
  x.save();
  x.translate(cx - 150, PT - 30);
  x.rotate((-72 * Math.PI) / 180);
  drawRows(x, LID, -7 * cell, -3.5 * cell, cell, col);
  x.restore();
  drawArt(x, "sparkle", cx + 112, by - 10, 54);
  drawArt(x, "sparkle", cx + 168, by + 50, 36);

  // 見出し
  x.textAlign = "center";
  x.fillStyle = "#565d86";
  x.font = f(32);
  x.fillText(PAPER_K, cx, 282);
  let ts = 56;
  x.font = f(ts);
  while (ts > 30 && x.measureText(L.title).width > 860) {
    ts -= 2;
    x.font = f(ts);
  }
  x.fillStyle = NAVY;
  x.fillText(L.title, cx, 340);
  const dots = (y: number) => {
    x.fillStyle = "#9fb3cf";
    for (let px = 150; px < W - 150; px += 26) x.fillRect(px, y, 14, 5);
  };
  dots(390);

  // ことば・夢中・色・小物・おわりのことばの大きさを決める（紙に入りきらなければ、1 段ずつ小さく）
  const TOP = 414;
  const BOTTOM = PB - 30;
  const GAPS = 22 + 26 + 18;
  const plan = (t: { w: number; f: number; e: number }) => {
    x.font = f(t.w);
    const wl = L.words.map((w) => wrapText(x, w, 860));
    const wlh = Math.round(t.w * 1.32);
    const wordsH = wl.reduce((a, l) => a + l.length, 0) * wlh + Math.max(0, wl.length - 1) * 18;
    x.font = f(t.f);
    const flh = Math.round(t.f * 1.3);
    const fl = L.facts.map((fa) => wrapText(x, fa.text, 720));
    const rows = fl.map((ls) => Math.max(96, ls.length * flh + 22));
    const elh = Math.round(t.e * 1.4);
    const total = wordsH + GAPS + rows.reduce((a, b) => a + b, 0) + L.end.length * elh;
    return { t, wl, wlh, wordsH, flh, fl, rows, elh, total };
  };
  const tiers = [
    { w: 60, f: 38, e: 36 },
    { w: 54, f: 36, e: 34 },
    { w: 48, f: 34, e: 32 },
    { w: 44, f: 30, e: 28 },
  ];
  let P = plan(tiers[0]);
  for (const t of tiers.slice(1)) {
    if (TOP + P.total <= BOTTOM) break;
    P = plan(t);
  }
  // あまった高さは、ことばのまわり（6 割）と、まとまりのあいだ（4 割）へ
  const slack = Math.max(0, BOTTOM - TOP - P.total);
  const region = P.wordsH + slack * 0.6;
  const gap = (slack * 0.4) / 2;

  // ことば（大きく）
  x.fillStyle = NAVY;
  x.font = f(P.t.w);
  let y = TOP + (region - P.wordsH) / 2 + P.wlh / 2;
  P.wl.forEach((ls) => {
    ls.forEach((t) => {
      x.fillText(t, cx, y);
      y += P.wlh;
    });
    y += 18;
  });
  const d2 = TOP + region + 22;
  dots(d2);

  // 夢中・色・小物（左に絵、右にことば）
  x.textAlign = "left";
  x.font = f(P.t.f);
  let fy = d2 + 26 + gap;
  L.facts.forEach((fa, i) => {
    const ls = P.fl[i];
    const rowH = P.rows[i];
    const mid = fy + rowH / 2;
    if (fa.cap) {
      // とじたカプセル（ふた・からだ・ふう。4 画素で 1 マス）
      const k = 4;
      const left = 176 - 7 * k;
      const top = Math.round(mid - 9.5 * k);
      drawRows(x, BODY, left, top + 6 * k, k);
      drawRows(x, LID, left, top, k, fa.color ?? NAVY);
      drawRows(x, SEAL, left, top + 4 * k, k);
    } else if (fa.art) drawArt(x, fa.art, 176, mid, 84, fa.color ?? NAVY);
    x.fillStyle = NAVY;
    ls.forEach((t, k) => x.fillText(t, 250, mid - ((ls.length - 1) * P.flh) / 2 + k * P.flh));
    fy += rowH;
  });

  // おわりのことば
  x.textAlign = "center";
  x.font = f(P.t.e);
  x.fillStyle = NAVY;
  const ey = fy + 18 + gap;
  L.end.forEach((t, k) => x.fillText(t, cx, ey + P.elh / 2 + k * P.elh));

  // 紙の下（テーマと、サイトの名前）
  x.fillStyle = "#4c3ec9";
  x.font = f(36);
  x.fillText(THEME, cx, 1286);
  x.fillStyle = NAVY;
  x.font = f(26);
  x.fillText(SITE, cx, 1328);

  return new Promise<Blob | null>((ok) => c.toBlob((b) => ok(b), "image/png"));
}

/* ───── 小さな部品 ───── */

/** 絵を box の四角に入る大きさで（たて長・横長の絵も、同じくらいの大きさに見えるように） */
function ArtIcon({ art, box, color }: { art: Art; box: number; color?: string }) {
  const rows = rowsOf(art);
  const w = widthOf(rows);
  return <Pixels rows={rows} size={Math.round((box * w) / Math.max(w, rows.length))} style={color ? { color } : undefined} />;
}

/** カプセル（ふた・からだ・ふう。大きさは、まわりの箱の幅に合わせる） */
function CapArt({ color, seal = true, className = "" }: { color: string; seal?: boolean; className?: string }) {
  return (
    <span className={className ? `hs-tc-cap ${className}` : "hs-tc-cap"} style={{ color }}>
      <Pixels rows={BODY} size={14} className="hs-tc-cap-body" />
      <Pixels rows={LID} size={14} className="hs-tc-cap-lid" />
      {seal && <Pixels rows={SEAL} size={14} className="hs-tc-cap-seal" />}
    </span>
  );
}

/* ───── 画面 ───── */

export function SecretTimeCapsule() {
  const day = useDay();
  return (
    <section className="hm-sec hs-tc" aria-labelledby="hs-tc-h">
      <div className="hm-wrap">
        <h2 id="hs-tc-h" className="hm-h2 px-title">
          未来へのタイムカプセル
        </h2>
        <p className="hm-lead">
          <span className="keep">いまの 気もちを えらんで、</span>
          <span className="keep">カプセルに つめて うめよう。</span>{" "}
          <span className="keep">ひらく日に なったら、</span>
          <span className="keep">未来の あなたに 手紙が とどきます。</span>
        </p>
        {/* ひらく日は、その端末の日づけで決める（サーバーで描くときは、場所だけ取っておく） */}
        {day ? <TimeCapsule day={day} /> : <div className="hs-tc-wait" aria-hidden="true" />}
      </div>
    </section>
  );
}

type Mode =
  | { k: "home" }
  | { k: "make"; step: number }
  | { k: "seal"; cap: Cap }
  | { k: "bury"; id: string }
  | { k: "dig"; id: string }
  | { k: "letter"; id: string; intro: boolean };
type Draft = { words: string[]; muchu: string | null; color: number | null; item: string | null; when: When | null };
const NO_DRAFT: Draft = { words: [], muchu: null, color: null, item: null, when: null };
/** えらばずに［つぎへ］を押したときの、ひとこと */
const HINTS = ["ことばを 1 こ えらんでね。", "夢中を 1 つ えらんでね。", "色と 小物を 1 つずつ えらんでね。", "ひらく日を えらんでね。"];
/** 描いたあとに、どこへ移るか（focus：キーボード・読み上げの人のため。scroll：その所を画面に入れる） */
type Go = { focus?: string; scroll?: string };

function TimeCapsule({ day }: { day: string }) {
  const r = useRec();
  const [mode, setMode] = useState<Mode>({ k: "home" });
  const [draft, setDraft] = useState<Draft>(NO_DRAFT);
  /** つめた回数（カプセルがはねる） */
  const [put, setPut] = useState(0);
  /** えらばずに［つぎへ］を押した回数（説明をゆらす） */
  const [hint, setHint] = useState(0);
  /** 「ほりだして、けしますか？」を出しているカプセル */
  const [ask, setAsk] = useState<string | null>(null);
  /** うめたばかりのカプセル（「うめたよ！」の札） */
  const [fresh, setFresh] = useState<string | null>(null);
  /** 読み上げだけの知らせ */
  const [said, setSaid] = useState("");
  const timers = useRef<number[]>([]);
  const go = useRef<Go | null>(null);

  // ほかのページへ行ったら、動きの続きを止める
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  // 描き終わってから、決めておいた所へ移る（画面が変わったあと）。
  // scroll の所の上のはしが、画面の上（帯の下）から下 6 割のあいだに無ければ、上のはしを画面の上へ
  // （スマホで［つぎへ］を下で押したとき、次の手順のはじめから見られるように。長い所は nearest では動かない）
  useEffect(() => {
    const g = go.current;
    if (!g) return;
    go.current = null;
    // 出していない所（古いブラウザの畑）は、無いものとする
    const found = g.scroll ? document.getElementById(g.scroll) : null;
    const box = found && found.getClientRects().length > 0 ? found : null;
    if (box) {
      const top = box.getBoundingClientRect().top;
      if (top < 60 || top > window.innerHeight * 0.6) box.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
    }
    const el = g.focus ? document.getElementById(g.focus) : null;
    if (el) el.focus({ preventScroll: !!box });
  });

  const later = (ms: number, f: () => void) => {
    timers.current.push(window.setTimeout(f, ms));
  };

  const caps = r.caps;
  const buried = caps.filter((c) => !c.opened).sort((a, b) => a.slot - b.slot);
  const opened = caps.filter((c) => c.opened).sort((a, b) => ((a.opened ?? "") === (b.opened ?? "") ? (a.id < b.id ? 1 : -1) : (a.opened ?? "") < (b.opened ?? "") ? 1 : -1));
  const canMake = buried.length < MAX_BURIED;

  const start = () => {
    if (!canMake) return;
    primeAudio();
    setDraft(NO_DRAFT);
    setHint(0);
    setAsk(null);
    setFresh(null);
    setSaid("");
    setMode({ k: "make", step: 0 });
    go.current = { focus: "hs-tc-step", scroll: "hs-tc-make" };
  };

  /* ── つめる ── */

  const okStep = (s: number) => (s === 0 ? draft.words.length > 0 : s === 1 ? !!draft.muchu : s === 2 ? draft.color !== null && !!draft.item : !!draft.when);
  const putIn = (patch: Partial<Draft>, k: number) => {
    primeAudio();
    setDraft((d) => ({ ...d, ...patch }));
    putSound(k);
    setPut((p) => p + 1);
  };
  const pickWord = (id: string, k: number) => {
    if (draft.words.includes(id)) {
      setDraft((d) => ({ ...d, words: d.words.filter((w) => w !== id) }));
      return;
    }
    // 3 こ目をえらんだら、さいしょにえらんだものと入れかえる（2 こまで）
    putIn({ words: [...draft.words, id].slice(-2) }, k);
  };
  const toStep = (step: number) => {
    setHint(0);
    setMode({ k: "make", step });
    go.current = { focus: "hs-tc-step", scroll: "hs-tc-make" };
  };
  const next = (step: number) => {
    if (!okStep(step)) {
      setHint((h) => h + 1);
      setSaid(HINTS[step]);
      return;
    }
    toStep(step + 1);
  };
  const back = (step: number) => {
    if (step > 0) {
      toStep(step - 1);
      return;
    }
    setHint(0);
    setMode({ k: "home" });
    go.current = { focus: "hs-tc-new" };
  };

  /* ── うめる ── */

  const bury = () => {
    // えらんでいない手順があれば、そこへ（ひらく日なら、ひとことだけ）
    const bad = [0, 1, 2, 3].find((k) => !okStep(k));
    if (bad !== undefined) {
      if (bad === 3) next(3);
      else toStep(bad);
      return;
    }
    const used = new Set(buried.map((c) => c.slot));
    const slot = [0, 1, 2].find((s) => !used.has(s));
    if (slot === undefined || !draft.muchu || draft.color === null || !draft.item || !draft.when) return;
    primeAudio();
    const today = todayKey();
    const cap: Cap = {
      id: stamp().toString(36),
      slot,
      made: today,
      open: openDayOf(draft.when, today),
      when: draft.when,
      words: draft.words,
      muchu: draft.muchu,
      color: draft.color,
      item: draft.item,
    };
    // 先に記録する（動きのとちゅうで画面をとじても、うまっているように）
    addCap(cap);
    unlock("tcap");
    const done = () => {
      setMode({ k: "home" });
      setFresh(cap.id);
      setSaid(`うめました。ひらく日は ${longDate(cap.open)}。あと ${daysLeft(cap.open, today)} 日です。`);
      go.current = { focus: `hs-tc-cap-${cap.id}`, scroll: "hs-tc-field" };
    };
    if (plain()) {
      burySound();
      done();
      return;
    }
    sealSound();
    setMode({ k: "seal", cap });
    // ふたがしまるところ（作るところの上）を見せる
    go.current = { scroll: "hs-tc-make" };
    later(SEAL_MS, () => {
      burySound();
      setMode({ k: "bury", id: cap.id });
      setSaid("カプセルを うめています。");
      go.current = { scroll: "hs-tc-field" };
    });
    later(SEAL_MS + BURY_MS, done);
  };

  /* ── ひらく・ほりだして やめる ── */

  const openCap = (cap: Cap) => {
    primeAudio();
    markOpened(cap.id, todayKey());
    setAsk(null);
    setFresh(null);
    const show = (intro: boolean) => {
      musicBox(cap.color);
      setSaid("");
      setMode({ k: "letter", id: cap.id, intro });
      go.current = { focus: "hs-tc-letter-h", scroll: "hs-tc-letter" };
    };
    if (plain()) {
      show(false);
      return;
    }
    digSound();
    setMode({ k: "dig", id: cap.id });
    setSaid("カプセルを ほりだしています。");
    go.current = { scroll: "hs-tc-field" };
    later(DIG_MS, () => show(true));
  };
  const askRemove = (id: string) => {
    setAsk(id);
    go.current = { focus: `hs-tc-keep-${id}` };
  };
  const keep = (id: string) => {
    setAsk(null);
    go.current = { focus: `hs-tc-dig-${id}` };
  };
  const remove = (id: string) => {
    removeCap(id);
    setAsk(null);
    setFresh(null);
    setSaid("カプセルを ほりだして、けしました。");
    go.current = { focus: "hs-tc-new" };
  };
  const read = (id: string) => {
    setAsk(null);
    setFresh(null);
    setMode({ k: "letter", id, intro: false });
    go.current = { focus: "hs-tc-letter-h", scroll: "hs-tc-letter" };
  };
  const closeLetter = (id: string) => {
    setMode({ k: "home" });
    // 来たところ（ひらいた カプセルの［手紙を 見る］）へもどる
    go.current = { focus: `hs-tc-read-${id}` };
  };

  const letterCap = mode.k === "letter" ? caps.find((c) => c.id === mode.id) : undefined;

  return (
    <div className="hs-tc-box">
      {mode.k === "make" || mode.k === "seal" ? (
        <Maker
          day={day}
          draft={mode.k === "seal" ? capDraft(mode.cap) : draft}
          step={mode.k === "make" ? mode.step : 3}
          sealing={mode.k === "seal"}
          put={put}
          hint={hint}
          okStep={okStep}
          onWord={pickWord}
          onPut={putIn}
          onNext={next}
          onBack={back}
          onBury={bury}
        />
      ) : letterCap ? (
        <Letter cap={letterCap} intro={mode.k === "letter" && mode.intro} onClose={() => closeLetter(letterCap.id)} />
      ) : (
        <>
          <Field caps={caps} today={day} mode={mode} />
          {/* 手紙のカプセルが、ほかのタブで消えたときも、ここへもどる */}
          {(mode.k === "home" || mode.k === "letter") && (
            <>
              {buried.length > 0 && (
                <ul className="hs-tc-caps" aria-label="うまっている カプセル">
                  {buried.map((c) => (
                    <CapCard
                      key={c.id}
                      cap={c}
                      today={day}
                      fresh={fresh === c.id}
                      asking={ask === c.id}
                      onOpen={() => openCap(c)}
                      onAsk={() => askRemove(c.id)}
                      onKeep={() => keep(c.id)}
                      onRemove={() => remove(c.id)}
                    />
                  ))}
                </ul>
              )}
              <div className="hs-tc-act">
                {canMake ? (
                  <>
                    <button id="hs-tc-new" type="button" className="hm-btn hm-btn--main hs-tc-new" onClick={start}>
                      <Sprite name="hourglass" size={22} />
                      カプセルを つくる
                    </button>
                    <p className="hs-tc-max">
                      {buried.length === 0 ? (
                        <span className="keep">{`カプセルは ${MAX_BURIED} こまで うめられます。`}</span>
                      ) : (
                        <span className="keep">{`あと ${MAX_BURIED - buried.length} こ うめられます。`}</span>
                      )}
                    </p>
                  </>
                ) : (
                  <p className="hs-tc-max is-full">
                    <span className="keep">{`カプセルは ${MAX_BURIED} こまで。`}</span>
                    <span className="keep">ひらいたら、また つくれます。</span>
                  </p>
                )}
                <SoundSwitch className="hs-tc-sound" />
              </div>
              {opened.length > 0 && (
                <div className="hs-tc-done">
                  <h3 className="hs-tc-done-h">ひらいた カプセル</h3>
                  <ul className="hs-tc-done-list">
                    {opened.map((c) => (
                      <li key={c.id} style={{ "--c": (COLORS[c.color] ?? COLORS[0]).hex } as CSSProperties}>
                        <span className="hs-tc-done-art" aria-hidden="true">
                          <Pixels rows={LETTER} size={30} />
                        </span>
                        <span className="hs-tc-done-t">
                          <span className="keep">{`${longDate(c.made)}に うめて、`}</span>
                          <span className="keep">{`${longDate(c.opened ?? c.made)}に ひらいた`}</span>
                        </span>
                        <button id={`hs-tc-read-${c.id}`} type="button" className="hs-tc-read" onClick={() => read(c.id)}>
                          手紙を 見る
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

/** なかみの表の、えらんでいない所（見た目は「？」、読み上げは「未選択」） */
function Unset() {
  return (
    <>
      <span aria-hidden="true">？</span>
      <span className="sr-only">未選択</span>
    </>
  );
}

/** うめているところの見本（えらんだものを、そのまま） */
const capDraft = (c: Cap): Draft => ({ words: c.words, muchu: c.muchu, color: c.color, item: c.item, when: c.when });

/* ───── 畑（うまっているカプセル。絵だけ。読み上げは、下の札で） ───── */

function Field({ caps, today, mode }: { caps: Cap[]; today: string; mode: Mode }) {
  const anim = mode.k === "bury" || mode.k === "dig" ? mode.id : null;
  const shown = caps.filter((c) => c.slot < MAX_BURIED && (!c.opened || (mode.k === "dig" && c.id === mode.id)));
  return (
    <div id="hs-tc-field" className="hs-tc-field" aria-hidden="true">
      <span className="hs-tc-cloud is-1">
        <Pixels rows={CLOUD} size={64} />
      </span>
      <span className="hs-tc-cloud is-2">
        <Pixels rows={CLOUD} size={48} />
      </span>
      <span className="hs-tc-ground" />
      {FLOWER_COLORS.map((c, k) => (
        <span key={c} className={`hs-tc-flower is-${k + 1}`}>
          <Pixels rows={FLOWER} size={9} style={{ color: c }} />
        </span>
      ))}
      {/* あいている場所（点線。カプセルは 3 こまで） */}
      {[0, 1, 2]
        .filter((s) => !shown.some((c) => c.slot === s))
        .map((s) => (
          <span key={s} className={`hs-tc-free is-s${s}`} />
        ))}
      {shown.map((c) => {
        const ready = !c.opened && daysLeft(c.open, today) <= 0;
        const hex = (COLORS[c.color] ?? COLORS[0]).hex;
        const cls = ["hs-tc-slot", `is-s${c.slot}`, ready && "is-ready", anim === c.id && (mode.k === "bury" ? "is-bury" : "is-dig")].filter(Boolean).join(" ");
        return (
          <span key={c.id} className={cls} style={{ "--c": hex } as CSSProperties}>
            <span className="hs-tc-hole" />
            <span className="hs-tc-incap">
              <CapArt color={hex} />
            </span>
            <span className="hs-tc-mound">
              <Pixels rows={MOUND} size={60} />
            </span>
            <span className="hs-tc-flag">
              <Pixels rows={FLAG} size={20} style={{ color: hex }} />
            </span>
            {ready && (
              <span className="hs-tc-sparks">
                {[0, 1, 2].map((k) => (
                  <i key={k} style={{ "--k": k } as CSSProperties}>
                    <Sprite name="sparkle" size={18} />
                  </i>
                ))}
              </span>
            )}
            {anim === c.id && (
              <span className="hs-tc-dirt">
                {[0, 1, 2, 3, 4, 5].map((k) => (
                  <i key={k} style={{ "--k": k } as CSSProperties} />
                ))}
              </span>
            )}
            {anim === c.id && mode.k === "dig" && (
              <span className="hs-tc-shovel">
                <Pixels rows={SHOVEL} size={24} />
              </span>
            )}
          </span>
        );
      })}
      {mode.k === "bury" && <span className="hs-tc-say">うめています…</span>}
      {mode.k === "dig" && <span className="hs-tc-say">ほりだしています…</span>}
    </div>
  );
}

/* ───── うまっているカプセルの札 ───── */

function CapCard({
  cap,
  today,
  fresh,
  asking,
  onOpen,
  onAsk,
  onKeep,
  onRemove,
}: {
  cap: Cap;
  today: string;
  fresh: boolean;
  asking: boolean;
  onOpen: () => void;
  onAsk: () => void;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const left = daysLeft(cap.open, today);
  const ready = left <= 0;
  const col = COLORS[cap.color] ?? COLORS[0];
  const onAskKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") onKeep();
  };
  return (
    <li
      id={`hs-tc-cap-${cap.id}`}
      tabIndex={-1}
      className={["hs-tc-card", ready && "is-ready", fresh && "is-fresh"].filter(Boolean).join(" ")}
      style={{ "--c": col.hex } as CSSProperties}
      aria-labelledby={`hs-tc-name-${cap.id}`}
    >
      <div className="hs-tc-card-top">
        <span className="hs-tc-card-art" aria-hidden="true">
          <CapArt color={col.hex} />
        </span>
        <p id={`hs-tc-name-${cap.id}`} className="hs-tc-card-name">
          <span className="keep">{`${col.name}の カプセル`}</span>
          <small className="keep">{`${longDate(cap.made)}に うめた`}</small>
        </p>
        {fresh && (
          <span className="hs-tc-fresh" aria-hidden="true">
            うめたよ！
          </span>
        )}
      </div>
      <p className="hs-tc-card-day">
        <span className="hs-tc-k">ひらく日</span>
        <span className="keep hs-tc-date">{longDate(cap.open)}</span>
      </p>
      {ready ? (
        <div className="hs-tc-card-go">
          <p className="hs-tc-ready">
            <Sprite name="sparkle" size={18} />
            <span className="keep">タイムカプセルが</span>
            <span className="keep">ひらけます！</span>
          </p>
          <button type="button" className="hm-btn hm-btn--main hs-tc-open" onClick={onOpen}>
            ひらく<span className="sr-only">{`（${col.name}の カプセル）`}</span>
          </button>
        </div>
      ) : asking ? (
        <div className="hs-tc-ask" role="group" aria-labelledby={`hs-tc-ask-${cap.id}`} onKeyDown={onAskKey}>
          <p id={`hs-tc-ask-${cap.id}`} className="hs-tc-ask-t">
            <span className="keep">ほりだして、けしますか？</span>
            <span className="keep">なかみは もどせません。</span>
          </p>
          <div className="hs-tc-ask-bar">
            <button type="button" className="hs-tc-del" onClick={onRemove}>
              ほりだして けす
            </button>
            <button id={`hs-tc-keep-${cap.id}`} type="button" className="hs-tc-keep" onClick={onKeep}>
              うめたままにする
            </button>
          </div>
        </div>
      ) : (
        <div className="hs-tc-card-go">
          <p className="hs-tc-left">
            あと <b>{left}</b>
            {" 日"}
          </p>
          <button id={`hs-tc-dig-${cap.id}`} type="button" className="hs-tc-dig" onClick={onAsk}>
            ほりだして やめる<span className="sr-only">{`（${col.name}の カプセル）`}</span>
          </button>
        </div>
      )}
    </li>
  );
}

/* ───── つめる（4 つの手順） ───── */

const STEP_Q = ["未来の じぶんへの ことば", "いまの 夢中は？", "カプセルの 色と、小物", "いつ ひらく？"];
const STEP_SUB = ["1 こか 2 こ、えらんでね。", "1 つ えらんでね。", "色を 1 つ、いっしょに いれる 小物を 1 つ。", "ひらく日まで、なかみは 見られません。"];

function Maker({
  day,
  draft,
  step,
  sealing,
  put,
  hint,
  okStep,
  onWord,
  onPut,
  onNext,
  onBack,
  onBury,
}: {
  day: string;
  draft: Draft;
  step: number;
  sealing: boolean;
  put: number;
  hint: number;
  okStep: (s: number) => boolean;
  onWord: (id: string, k: number) => void;
  onPut: (patch: Partial<Draft>, k: number) => void;
  onNext: (step: number) => void;
  onBack: (step: number) => void;
  onBury: () => void;
}) {
  const hex = draft.color === null ? WHITE : COLORS[draft.color].hex;
  const mu = MUCHU.find((m) => m.id === draft.muchu);
  const it = ITEMS.find((m) => m.id === draft.item);
  const wordTexts = draft.words.map((id) => WORDS.find((w) => w.id === id)?.text ?? "");
  const year = anniv(day);
  const WHENS: { id: When; label: string }[] = [
    { id: "week", label: "1 週間後" },
    { id: "month", label: "1 か月後" },
    { id: "year", label: `${Number(year.slice(0, 4)) - EVENT_YEAR} 周年の日` },
  ];
  const whenText = draft.when ? longDate(openDayOf(draft.when, day)) : "";
  const showHint = hint > 0 && !okStep(step);

  return (
    <div id="hs-tc-make" className={sealing ? "hs-tc-make is-seal" : "hs-tc-make"}>
      <div className="hs-tc-bench">
        {/* えらんだものが、カプセルの口からのぞく（絵。中身は右の表で読める） */}
        <div className="hs-tc-big" aria-hidden="true" style={{ color: hex }}>
          <span className="hs-tc-inside">
            {draft.words.length > 0 && (
              <span key={`w${draft.words.join()}`} className="hs-tc-in is-letter">
                <Pixels rows={LETTER} size={30} />
              </span>
            )}
            {mu && (
              <span key={`m${mu.id}`} className="hs-tc-in">
                <ArtIcon art={mu.art} box={30} />
              </span>
            )}
            {it && (
              <span key={`i${it.id}`} className="hs-tc-in">
                <ArtIcon art={it.art} box={30} color={WHITE} />
              </span>
            )}
          </span>
          <Pixels rows={BODY} size={14} className="hs-tc-cap-body" />
          <Pixels rows={LID} size={14} className="hs-tc-cap-lid" />
          <Pixels rows={SEAL} size={14} className="hs-tc-cap-seal" />
          {put > 0 && <span key={put} className="hs-tc-puff" />}
        </div>
        <ul className="hs-tc-list" aria-label="カプセルの なかみ">
          <li className={wordTexts.length ? "is-words is-set" : "is-words"}>
            <span className="hs-tc-list-k">ことば</span>
            <span className="hs-tc-list-v">
              {wordTexts.length
                ? wordTexts.map((t) => (
                    <span key={t} className="hs-tc-list-w">
                      {t}
                    </span>
                  ))
                : <Unset />}
            </span>
          </li>
          <li className={mu ? "is-set" : undefined}>
            <span className="hs-tc-list-k">夢中</span>
            <span className="hs-tc-list-v">{mu ? mu.name : <Unset />}</span>
          </li>
          <li className={draft.color !== null ? "is-set" : undefined}>
            <span className="hs-tc-list-k">色</span>
            <span className="hs-tc-list-v">
              {draft.color !== null ? (
                <>
                  <i className="hs-tc-chip" style={{ background: hex }} aria-hidden="true" />
                  {COLORS[draft.color].name}
                </>
              ) : (
                <Unset />
              )}
            </span>
          </li>
          <li className={it ? "is-set" : undefined}>
            <span className="hs-tc-list-k">小物</span>
            <span className="hs-tc-list-v">{it ? it.name : <Unset />}</span>
          </li>
          <li className={draft.when ? "is-set" : undefined}>
            <span className="hs-tc-list-k">ひらく日</span>
            <span className="hs-tc-list-v">{draft.when ? <span className="keep">{whenText}</span> : <Unset />}</span>
          </li>
        </ul>
      </div>

      {sealing ? (
        <p className="hs-tc-sealing">
          <span className="keep">ふたを しめて、</span>
          <span className="keep">ふうを しました。</span>
        </p>
      ) : (
        <>
          <div className="hs-tc-stephead">
            <p className="hs-tc-no">
              <span className="sr-only">てじゅん </span>
              {`${step + 1} / 4`}
            </p>
            <ol className="hs-tc-dots" aria-hidden="true">
              {[0, 1, 2, 3].map((k) => (
                <li key={k} className={k < step ? "is-done" : k === step ? "is-now" : undefined} />
              ))}
            </ol>
          </div>
          <h3 id="hs-tc-step" tabIndex={-1} className="hs-tc-q">
            {STEP_Q[step]}
          </h3>
          <p key={`h${hint}`} className={showHint ? "hs-tc-sub is-hint" : "hs-tc-sub"}>
            {showHint ? HINTS[step] : STEP_SUB[step]}
          </p>

          {step === 0 && (
            <div className="hs-tc-words" role="group" aria-labelledby="hs-tc-step">
              {WORDS.map((w, k) => {
                const n = draft.words.indexOf(w.id);
                return (
                  <button key={w.id} type="button" className="hs-tc-word" aria-pressed={n >= 0} onClick={() => onWord(w.id, k)}>
                    {n >= 0 && (
                      <span className="hs-tc-word-n" aria-hidden="true">
                        {n + 1}
                      </span>
                    )}
                    {w.text}
                  </button>
                );
              })}
            </div>
          )}

          {step === 1 && (
            <div className="hs-tc-grid" role="group" aria-labelledby="hs-tc-step">
              {MUCHU.map((m, k) => (
                <button key={m.id} type="button" className="hs-tc-pick" aria-pressed={draft.muchu === m.id} onClick={() => onPut({ muchu: m.id }, k)}>
                  <span className="hs-tc-pick-art" aria-hidden="true">
                    <ArtIcon art={m.art} box={38} />
                  </span>
                  <span className="hs-tc-pick-t">{m.name}</span>
                </button>
              ))}
            </div>
          )}

          {step === 2 && (
            <>
              <p id="hs-tc-l-color" className="hs-tc-l">
                色
              </p>
              <div className="hs-tc-colors" role="group" aria-labelledby="hs-tc-l-color">
                {COLORS.map((c, k) => (
                  <button
                    key={c.hex}
                    type="button"
                    className="hs-tc-color"
                    aria-pressed={draft.color === k}
                    style={{ "--c": c.hex } as CSSProperties}
                    onClick={() => onPut({ color: k }, k)}
                  >
                    <span className="hs-tc-color-art" aria-hidden="true">
                      <Sprite name="bandana" size={30} style={{ color: c.hex }} />
                    </span>
                    <span className="hs-tc-pick-t">{c.name}</span>
                  </button>
                ))}
              </div>
              <p id="hs-tc-l-item" className="hs-tc-l">
                いっしょに いれる 小物
              </p>
              <div className="hs-tc-grid" role="group" aria-labelledby="hs-tc-l-item">
                {ITEMS.map((m, k) => (
                  <button key={m.id} type="button" className="hs-tc-pick" aria-pressed={draft.item === m.id} onClick={() => onPut({ item: m.id }, k + 3)}>
                    <span className="hs-tc-pick-art" aria-hidden="true">
                      <ArtIcon art={m.art} box={38} color={WHITE} />
                    </span>
                    <span className="hs-tc-pick-t">{m.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="hs-tc-whens" role="group" aria-labelledby="hs-tc-step">
                {WHENS.map((w, k) => (
                  <button key={w.id} type="button" className="hs-tc-when" aria-pressed={draft.when === w.id} onClick={() => onPut({ when: w.id }, k * 2)}>
                    <b>{w.label}</b>
                    <span className="keep">{longDate(openDayOf(w.id, day))}</span>
                  </button>
                ))}
              </div>
              <p className="hs-tc-privacy">
                <span className="keep">この端末のブラウザにだけ しまいます。</span>
                <span className="keep">どこにも送りません</span>
                <span className="keep">（ブラウザの記録を消すと、なくなります）。</span>
              </p>
            </>
          )}

          <div className="hs-tc-nav">
            <button type="button" className="hm-btn hs-tc-back" onClick={() => onBack(step)}>
              {step === 0 ? "やめる" : "もどる"}
            </button>
            {step < 3 ? (
              <button type="button" className="hm-btn hm-btn--main hs-tc-next" aria-disabled={!okStep(step) || undefined} onClick={() => onNext(step)}>
                つぎへ
              </button>
            ) : (
              <button type="button" className="hm-btn hm-btn--main hs-tc-next" aria-disabled={!okStep(3) || undefined} onClick={onBury}>
                うめる
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ───── 手紙 ───── */

function Letter({ cap, intro, onClose }: { cap: Cap; intro: boolean; onClose: () => void }) {
  const L = letterOf(cap);
  const hex = (COLORS[cap.color] ?? COLORS[0]).hex;
  const saveRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  /** スマホで、共有から保存できなかったときに見せる画像（長押しで保存してもらう） */
  const [preview, setPreview] = useState<string | null>(null);

  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };

  const save = async () => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const h = document.getElementById("hs-tc-h");
      const font = h ? getComputedStyle(h).fontFamily : "sans-serif";
      const blob = await drawLetter(font, cap);
      if (!blob) throw new Error("no image");
      // スマホ（さわる画面）は、写真に残せるように「共有」から（iPhone の「画像を保存」）。できなければ、ファイルとして保存
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "タイムカプセルの手紙" });
          setSaid("手紙の画像を、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      // スマホ（とくに LINE などのアプリの中のブラウザ）は、ファイルの保存が何も起きないことがある → 画像を大きく見せて、長押しで保存してもらう
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        setSaid("手紙の画像を出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // 保存が始まるまで少し待ってから、URL を片付ける
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (getSaved().sound) [0, 7, 12].forEach((n, k) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, k * 0.08));
      setSaid(`手紙の画像を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article id="hs-tc-letter" className={intro ? "hs-tc-letter is-intro" : "hs-tc-letter"} aria-labelledby="hs-tc-letter-h" style={{ "--c": hex } as CSSProperties}>
      {/* ひらいたカプセル（絵）：ふうがはがれて、ふたがとんで、手紙が出てくる */}
      <div className="hs-tc-ltop" aria-hidden="true">
        <span className="hs-tc-lcap" style={{ color: hex }}>
          <span className="hs-tc-lenv">
            <Pixels rows={LETTER} size={14} />
          </span>
          <Pixels rows={BODY} size={14} className="hs-tc-cap-body" />
          <Pixels rows={LID} size={14} className="hs-tc-cap-lid" />
          <Pixels rows={SEAL} size={14} className="hs-tc-cap-seal" />
        </span>
        <span className="hs-tc-lspark">
          {[0, 1, 2, 3].map((k) => (
            <i key={k} style={{ "--k": k } as CSSProperties}>
              <Sprite name="sparkle" size={18} />
            </i>
          ))}
        </span>
      </div>
      <div className="hs-tc-paper">
        <p className="hs-tc-paper-k">{PAPER_K}</p>
        <h3 id="hs-tc-letter-h" tabIndex={-1} className="hs-tc-paper-h">
          <span className="keep">{`${longDate(cap.made)}の`}</span> <span className="keep">あなたから</span>
        </h3>
        {L.words.length > 0 && (
          <div className="hs-tc-paper-words">
            {L.words.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}
        <ul className="hs-tc-facts">
          {L.facts.map((fa) => (
            <li key={fa.text}>
              <span className="hs-tc-facts-art" aria-hidden="true">
                {fa.cap ? <CapArt color={fa.color ?? WHITE} className="is-fact" /> : fa.art ? <ArtIcon art={fa.art} box={36} color={fa.color} /> : null}
              </span>
              <span>{fa.text}</span>
            </li>
          ))}
        </ul>
        <p className="hs-tc-paper-end">
          {L.end.map((t) => (
            <span key={t} className="keep">
              {t}
            </span>
          ))}
        </p>
        <p className="hs-tc-paper-theme">{THEME}</p>
      </div>
      <div className="hs-tc-bar">
        <button ref={saveRef} type="button" className="hm-btn hm-btn--main" onClick={save} aria-busy={busy}>
          画像で保存
        </button>
        <button type="button" className="hm-btn" onClick={onClose}>
          とじる
        </button>
      </div>
      <p className="hs-tc-saved" aria-live="polite">
        {said}
      </p>
      {preview && (
        <div
          className="hs-tc-preview"
          role="dialog"
          aria-modal="true"
          aria-label="保存する手紙の画像"
          onKeyDown={(e) => {
            if (e.key === "Escape") closePreview();
          }}
        >
          <div className="hs-tc-preview-in">
            {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
            <img src={preview} alt={`タイムカプセルの手紙（${longDate(cap.made)}の あなたから）`} />
            <p>
              <span className="keep">画像を長押しして、</span>
              <span className="keep">「写真に保存」などを選んでください。</span>
            </p>
            <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>
              とじる
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
