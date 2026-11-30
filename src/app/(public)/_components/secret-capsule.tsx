"use client";

/*
 * 夢中カプセル（ひみつのホーム）。カプセルの機械のハンドルを回すと、あの日の思い出のドット絵が 1 つ出てくる。集めたものは「ずかん」に。
 * 2026-11-30 ユーザー「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」→「6 周目も足す」で足した。
 * - ［カプセルを引く］（または機械のハンドル）を押すと、ハンドルが 1 回転（約 0.9 秒）→ 8 色のどれかのカプセルが、取り出し口から受け皿へ
 *   → カタカタゆれて（めずらしいほど、たくさんゆれる）→ ポンと開いて、中のドット絵が出る。動きを減らす設定では、開いた形ですぐ出す
 * - 中身は 24 こ（★ ふつう 14・★★ めずらしい 7・★★★ とてもめずらしい 3）。★ 70%・★★ 25%・★★★ 5% で選び、
 *   その中の半分は、持っていないものから選ぶ（いつかは、ずかんがうまるように）
 * - 1 日 3 回まで（その端末の日づけ。夜中の 0 時に、またもどる）。記録は localStorage の muchu-capsule にだけ残す
 *   （{ day, n, own: { 中身の id: 持っている数 }, dye, total }。残せないブラウザでも、この画面のあいだは引ける）
 * - そめたバンダナは、出たときのカプセルの色に染まる（もう一度出ると、染めなおし）
 * - はじめて引くと、ひみつ「夢中カプセル」。ずかんが半分（12 こ）そろうと、ひみつ「ずかん半分」。ぜんぶそろうと、知らせ「ずかん、コンプリート！」
 * - 音を出す設定のときは、ハンドルのカリカリ → コロン → カタカタ → ポン → 鐘（めずらしいほど、にぎやか）
 * - 開発のときだけ、?hsCapsule=reset で、今日の回数をもどせる（ためすため）
 * - 機械の絵は、読み上げには出さない（同じことを、ボタンと文で伝える）。キーボードでは［カプセルを引く］と、ずかんのボタンで遊べる
 */
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import { jumpTo } from "./secret-menu";
import { DYES } from "./secret-paint-engine";
import { playNote } from "./secret-sound";
import { emit, getSaved, missionBonus, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import "../secret-capsule.css";

type Rows = readonly string[];
const INK = "#1f2547";
/** カプセルの色の名前（8 色。secret-paint-engine.ts の DYES と同じ順） */
const IRO = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;

/* ───── 中身のドット絵（1 文字 = 1 マス。色の文字は sprites.tsx の PAL。c は style の color で色を付ける） ───── */

// 焼きそば（白いトレーに、ソースの麺・紅しょうが・青のり・わりばし）
const YAKISOBA: Rows = [
  "............kk..",
  "...........kTk..",
  ".....kkkkkkTkk..",
  "...kkOtOOtTOkk..",
  "..kOtOOrrTOtOk..",
  ".kOOtOOtTOtOOtk.",
  ".kOtGOtTOtOGOOk.",
  "kOtOOtOGOOtOOtOk",
  "kkkkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwwlk",
  ".kwwwwwwwwwwwlk.",
  "..kwwwwwwwwwlk..",
  "...kkkkkkkkkk...",
];
// おだんご（ピンク・白・緑。ピンクは c）
const DANGO: Rows = [
  "...........kkk.T",
  "..........kwcck.",
  ".........kwcccck",
  ".........kccccck",
  ".......kkkccccck",
  "......kwwwkccck.",
  ".....kwwwwwkkk..",
  ".....kwwwwwk....",
  "...kkkwwwwlk....",
  "..kwggkwwlk.....",
  ".kwggggkkk......",
  ".kgggggk........",
  ".kggggGk........",
  "..kggGk.........",
  ".T.kkk..........",
  "T...............",
];
// お茶（湯のみと湯気）
const TEA: Rows = [
  "...m....m...",
  "....m....m..",
  "...m....m...",
  "....m....m..",
  "............",
  ".kkkkkkkkkk.",
  "kgggggggggGk",
  "kkkkkkkkkkkk",
  "kwwwwwwwwwlk",
  "kbbbbbbbbbBk",
  "kwwwwwwwwwlk",
  ".kwwwwwwwlk.",
  ".kwwwwwwwlk.",
  "..kkkkkkkk..",
];
// 金平糖（小びんに色とりどり。ピンクは c）
const KONPEITO: Rows = [
  "....kkkk....",
  "...kttttk...",
  "...kTTTTk...",
  "....kkkk....",
  "....kwlk....",
  "..kkkwlkkk..",
  ".kwlllllllk.",
  "kwlllllllllk",
  "kwycwswcgylk",
  "kwswpcgyswlk",
  "kcgywcswpcyk",
  "kpswgyscwgsk",
  "kwcyspgycwsk",
  ".kkkkkkkkkk.",
];
// 射的のまと（赤と白の輪。まん中は金色）。v0.36.0：銃の形は、学校の行事のサイトには出さないことにして、まとにした
const TARGET: Rows = [
  ".......kk.......",
  "....kkkrrkkk....",
  "...krrrrrrrrk...",
  "..krrwwwwwwrrk..",
  ".krrwwrrrrwwrrk.",
  ".krwwrrwwrrwwrk.",
  ".krwrrwyywrrwrk.",
  "krrwrwyyyywrwrrk",
  "krrwrwyyyywrwrrk",
  ".krwrrwyywrrwrk.",
  ".krwwrrwwrrwwrk.",
  ".krrwwrrrrwwrrk.",
  "..krrwwwwwwrrk..",
  "...krrrrrrrrk...",
  "....kkkrrkkk....",
  ".......kk.......",
];
// 押し花しおり（花びらは c）
const SHIORI: Rows = [
  "....rr......",
  "...r..r.....",
  "....rr......",
  ".kkkkkkkkkk.",
  ".kwwwkkwwwk.",
  ".kwwwwwwwwk.",
  ".kwwwccwwwk.",
  ".kwwcyycwwk.",
  ".kwwcyycwwk.",
  ".kwwwccwwwk.",
  ".kwwwwgwwwk.",
  ".kwgwwgwwwk.",
  ".kwwggggwwk.",
  ".kwwwwgwwwk.",
  ".kwwwwwwwwk.",
  ".kkkkkkkkkk.",
];
// テント（白い屋根と、水色のひらひら）
const TENT: Rows = [
  ".......kk.......",
  ".....kkwwkk.....",
  "...kkwwwwwlkk...",
  ".kkwwwwwwwwllkk.",
  "kwwwwwwwwwwwwllk",
  "kkkkkkkkkkkkkkkk",
  "kswswswswswswswk",
  ".kk.kk.kk.kk.kk.",
  ".m............m.",
  ".m............m.",
  ".m..kkkkkkkk..m.",
  ".m..koooooOk..m.",
  ".m..kkkkkkkk..m.",
  ".m..k......k..m.",
];
// マイク
const MIC: Rows = [
  "..........kkkk..",
  ".........kmlmlk.",
  "........kmlwlmlk",
  "........klwlmlmk",
  "........kmlmlmlk",
  "........kkmlmlk.",
  ".......kddkkkk..",
  "......kdmdk.....",
  ".....kdmdk......",
  "....kdmdk.......",
  "...kdmdk........",
  "..kdmdk.........",
  ".kdddk..........",
  ".kkkk...........",
];
// 校舎（時計と、まど）
const SCHOOL: Rows = [
  "......kkkk......",
  ".....kwkwwk.....",
  ".....kwkkwk.....",
  ".....kwwwwk.....",
  ".kkkkkkkkkkkkkk.",
  ".kmmmmmmmmmmmmk.",
  "kkkkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwwwk",
  "kwsswsswwsswsswk",
  "kwsswsswwsswsswk",
  "kwwwwwwwwwwwwwwk",
  "kwsswsswwsswsswk",
  "kwsswsswwsswsswk",
  "kwwwwwkkkkwwwwwk",
  "kwsswkTTTTkwsswk",
  "kkkkkkkkkkkkkkkk",
];
// 送迎バス
const BUS: Rows = [
  ".kkkkkkkkkkkkkk.",
  "kwwwwwwwwwwwwwwk",
  "kwsskssksskssskk",
  "kwsskssksskssssk",
  "kwwwwwwwwwwwwwwk",
  "kggggggggggggggk",
  "kwwwwwwwwwwwwwyk",
  "kkkkkkkkkkkkkkkk",
  "..kdmdk...kdmdk.",
  "...kkk.....kkk..",
];
// 館内の地図（3 つ折り。赤いピン）
const MAP: Rows = [
  "..........kk....",
  ".........krrk...",
  ".........krwk...",
  "..kkkkk..kkkkkk.",
  ".kwwwwwkllkkwwwk",
  ".kwgggwkllgkwwwk",
  ".kwggwwkllggswwk",
  ".kwwwssklssswwwk",
  ".kwssswklswwwyyk",
  ".kswwwwklwyyywwk",
  ".kwwwyykyywwwwwk",
  ".kyyywwklwwwwgwk",
  ".kwwwwwkllwwwwwk",
  ".kkkkkkkkkkkkkkk",
];
// パンフ（水色の表紙に、緑のドット文字と紫の日づけ）
const PAMPH: Rows = [
  ".kkkkkkkkkkk",
  "kbssssssssk.",
  "kbsgsgsgggkl",
  "kbsgggsgsgkl",
  "kbsgsgsgggkl",
  "kbssssssssk.",
  "kbsgggsgsgkl",
  "kbsgsgsgggkl",
  "kbssssssssk.",
  "kbspppssssk.",
  "kbssssssssk.",
  "kbssssksssk.",
  "kbsssklkssk.",
  "kbssssksssk.",
  "kbsssssssskl",
  "kkkkkkkkkkkl",
  ".llllllllll.",
];
// アンケート（クリップボード）
const SURVEY: Rows = [
  "....kkkk....",
  "..kkmllmkk..",
  ".kTkkkkkkTk.",
  ".kTwwwwwwTk.",
  ".kTkkwwwwTk.",
  ".kTkrkllwTk.",
  ".kTkkwwwwTk.",
  ".kTwwwwwwTk.",
  ".kTkkwwwwTk.",
  ".kTkrkllwTk.",
  ".kTkkwwwwTk.",
  ".kTwwwwwwTk.",
  ".kTTTTTTTTk.",
  "..kkkkkkkk..",
];
// ピアノ
const PIANO: Rows = [
  "......kk........",
  ".....kdk........",
  "....kdmk........",
  "...kddk.........",
  "..kddk..........",
  ".kkkkkkkkkkkkkk.",
  "kddddddddddddddk",
  "kdmmmmmmddddddk.",
  "kkkkkkkkkkkkkk..",
  "kwkwwkwkwkwwkk..",
  "kwkwwkwkwkwwk...",
  "kwwwwwwwwwwwk...",
  "kkkkkkkkkkkkk...",
  ".kdk......kdk...",
  ".kdk......kdk...",
];
// スポットライト（ステージの床を照らす）
const SPOT: Rows = [
  "......kkkk......",
  ".....kmmlmk.....",
  "....kkddddkk....",
  "....kkkkkkkk....",
  ".....y.yy.y.....",
  "....y.y.y.y.....",
  ".....y.y.y.y....",
  "....y.y.y.y.y...",
  "...y.y.y.y.y....",
  "..y.y.y.y.y.y...",
  "...y.y.y.y.y.y..",
  "..y.y.y.y.y.y...",
  ".y.yyyywyyyy.y..",
  "kkyywwwwwwwyykkk",
  "kTTTTTTTTTTTTTTk",
  "kkkkkkkkkkkkkkkk",
];
// 夢中アワードのメダル
const MEDAL: Rows = [
  "..kkk....kkk..",
  "..krbk..kbrk..",
  "...kbrkkrbk...",
  "....kbrrbk....",
  ".....kkkk.....",
  "....kyyyyk....",
  "..kkyyyyyykk..",
  ".kyywyyyyyyOk.",
  ".kywyyOyyyyOk.",
  "kyyyyOOOyyyyOk",
  "kyyyOOOOOyyyOk",
  "kyyyyOOOyyyyOk",
  ".kyyyOyOyyyOk.",
  ".kyyyyyyyyOOk.",
  "..kkOOOOOOkk..",
  "....kkkkkk....",
];
// ひみつの鍵（持つ所は、バンダナのひし形）
const KEY: Rows = [
  "....k...........",
  "...kyk..........",
  "..kywyk.........",
  ".kyykyyk........",
  "kyyk.kyykkkkkkkk",
  ".kyykyykyyyyyyyk",
  "..kyyyk.kkkkOyOk",
  "...kyk......kOkk",
  "....k.......kk..",
];
/** 虹のバンダナ（しぼり染め：まん中の白から外へ、ピンク・紫・青・水色・緑・黄・オレンジ・赤。ピンクは c） */
function rainbowRows(n = 17): Rows {
  const c = (n - 1) / 2;
  const ring = ["w", "c", "p", "b", "s", "g", "y", "o", "r"];
  const rows: string[] = [];
  for (let y = 0; y < n; y++) {
    let line = "";
    for (let x = 0; x < n; x++) {
      const d = Math.abs(x - c) + Math.abs(y - c);
      line += d > c ? "." : d === c ? "k" : ring[d];
    }
    rows.push(line);
  }
  return rows;
}

/* ───── 中身の一覧（あの日の流れの順。ずかんの番号もこの順） ───── */

type Rank = 1 | 2 | 3;
const RANKS: Record<Rank, { stars: string; name: string }> = {
  1: { stars: "★", name: "ふつう" },
  2: { stars: "★★", name: "めずらしい" },
  3: { stars: "★★★", name: "とてもめずらしい" },
};
/** z は絵の大きさの倍率（小さな絵を、少し大きく見せる） */
type Def = { id: string; name: string; rank: Rank; desc: string; rows: Rows; tint?: string; z?: number };
const DEFS: readonly Def[] = [
  { id: "bus", name: "送迎バス", rank: 1, rows: BUS, desc: "会場までの道を、行ったり来たり。行きはわくわく、帰りはにこにこ。" },
  { id: "school", name: "校舎", rank: 1, rows: SCHOOL, desc: "いつもの校舎が、あの日はまるごと「夢中」の会場に。" },
  { id: "pamph", name: "パンフ", rank: 1, rows: PAMPH, desc: "水色の表紙に、緑のドット文字。あの日のすべてが、この 1 冊に。" },
  { id: "map", name: "館内の地図", rank: 1, rows: MAP, desc: "次はどこへ行こう？ 地図を見ながら、わくわく探検。" },
  { id: "white", name: "白いバンダナ", rank: 1, rows: SPRITES.bandana, tint: "#ffffff", desc: "みんなで身につけた、共通グッズ。スタートは、みんな同じ白から。" },
  { id: "tent", name: "テント", rank: 1, rows: TENT, desc: "外にならんだテント。その下に、たくさんの「いらっしゃいませ」。" },
  { id: "yakisoba", name: "焼きそば", rank: 1, rows: YAKISOBA, desc: "鉄板でジュージュー。ソースのいい香りに、思わず足が止まる。" },
  { id: "dango", name: "おだんご", rank: 1, rows: DANGO, tint: "#f4a3c4", desc: "エンカレ茶屋のおだんご。もちもちを、ひと口ずつ。" },
  { id: "tea", name: "お茶", rank: 1, rows: TEA, desc: "茶屋でひと休み。おだんごといっしょに、ほっとひと息。" },
  { id: "konpeito", name: "金平糖", rank: 1, rows: KONPEITO, tint: "#ee82b4", desc: "小さな星みたいな、色とりどりの金平糖。口の中で、ゆっくりあまい。" },
  { id: "target", name: "射的のまと", rank: 1, rows: TARGET, desc: "ねらいを定めて…ポン！ まん中に当たると、思わず声が出る。" },
  { id: "shiori", name: "押し花しおり", rank: 1, rows: SHIORI, tint: "#ee82b4", desc: "小さな花を、そっと閉じこめたしおり。本を開くたびに、あの日の色。" },
  { id: "mic", name: "マイク", rank: 1, rows: MIC, desc: "ステージの声を、会場に届けたマイク。どきどきの第一声。" },
  { id: "spot", name: "スポットライト", rank: 2, rows: SPOT, desc: "ステージを照らした光。その下で、それぞれの「夢中」がかがやいた。" },
  { id: "piano", name: "ピアノ", rank: 2, rows: PIANO, desc: "ステージに響いた、ピアノの音色。会場が、しんと聞き入った。" },
  { id: "note", name: "音符", rank: 2, rows: SPRITES.note, z: 1.6, desc: "館内に流れていた BGM。どこを歩いても、音楽がいっしょ。" },
  { id: "camera", name: "カメラ", rank: 2, rows: SPRITES.camera, desc: "はい、チーズ！ 写真の中に、あの日の笑顔が残っています。" },
  { id: "survey", name: "アンケート", rank: 1, rows: SURVEY, desc: "書いてくれた「楽しかった」が、いちばんのごほうびです。" },
  { id: "trophy", name: "トロフィー", rank: 2, rows: SPRITES.trophy, desc: "準備から当日まで、がんばったみんなへ。ありがとうのトロフィー。" },
  { id: "crown", name: "王冠", rank: 2, rows: SPRITES.crown, z: 1.25, desc: "夢中になったら、だれでも主役。今日の王冠は、あなたのもの。" },
  { id: "dyed", name: "そめたバンダナ", rank: 2, rows: SPRITES.bandana, desc: "同じ白から、それぞれの色へ。" },
  { id: "medal", name: "夢中アワードのメダル", rank: 3, rows: MEDAL, desc: "みんなの投票で決まった、夢中アワード。たくさんの「すごい！」が集まった。" },
  { id: "rainbow", name: "虹のバンダナ", rank: 3, rows: rainbowRows(), tint: "#ee82b4", desc: "8 色ぜんぶに染まった、ふしぎなバンダナ。夢中のぜんぶが、ここに。" },
  { id: "key", name: "ひみつの鍵", rank: 3, rows: KEY, desc: "このページのどこかを開ける鍵…かも？ 見つけたあなたは、とてもラッキー。" },
];

/** ずかんのマスの幅（絵のマスの数）。どの絵も、1 マスの大きさがそろう */
const TILE = 22;
type Item = Def & { no: number; pct: number; w: number; h: number };
const ITEMS: readonly Item[] = DEFS.map((d, i) => {
  const cols = Math.max(...d.rows.map((r) => r.length));
  const z = d.z ?? 1;
  // 機械の受け皿の上に出すときの大きさ（1.5 倍。横 28・たて 26 マスまで）
  const s = Math.min(1.5 * z, 28 / cols, 26 / d.rows.length);
  return { ...d, no: i + 1, pct: Math.min(100, Math.round(((cols * z) / TILE) * 1000) / 10), w: cols * s, h: d.rows.length * s };
});
const TOTAL = ITEMS.length;
const HALF = Math.ceil(TOTAL / 2);

/** 絵の色（c の所）。そめたバンダナは、出たときのカプセルの色 */
const tintOf = (it: Item, dye: number) => (it.id === "dyed" ? DYES[dye >= 0 ? dye : 3] : it.tint);
const descOf = (it: Item, dye: number) => (it.id === "dyed" ? `${it.desc}いまは、${IRO[dye >= 0 ? dye : 3]}に染まっています。` : it.desc);

/** 文を「、」「。」などの後ろで区切って、まとまりごとに折る（「あの｜日」と切れないように） */
function Phrases({ text }: { text: string }) {
  const parts = text.match(/[^、。！？…]+[、。！？…」]*/g) ?? [text];
  return (
    <>
      {parts.map((s, k) => (
        <Fragment key={k}>
          {/* 「！ 」の後ろの空白は、まとまりの外へ（行の頭に空白が出ないように） */}
          {s.startsWith(" ") && " "}
          <span className="keep">{s.trim()}</span>
        </Fragment>
      ))}
    </>
  );
}

/* ───── その端末だけの記録（localStorage の muchu-capsule） ───── */

const STORE_KEY = "muchu-capsule";
/** 1 日に引ける回数（v0.37.0：きょうのおねがいを 3 つともかなえた日は、+1 回） */
const LIMIT = 3;
const limitToday = () => LIMIT + (missionBonus() ? 1 : 0);
type Cap = { day: string; n: number; own: Readonly<Record<string, number>>; dye: number; total: number };
/** 画面に出す形（ready は、ブラウザで記録を読んだあと。サーバーで描くときは false＝日づけで変わる所を出さない）。limit はきょう引ける回数 */
type View = { ready: boolean; today: string; left: number; limit: number; cap: Cap };
const EMPTY: Cap = { day: "", n: 0, own: {}, dye: -1, total: 0 };
const SERVER_VIEW: View = { ready: false, today: "", left: LIMIT, limit: LIMIT, cap: EMPTY };

let cap: Cap | null = null;
let view: View | null = null;
const subs = new Set<() => void>();

function readCap(): Cap {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return EMPTY;
    const o = v as Partial<Record<keyof Cap, unknown>>;
    const own: Record<string, number> = {};
    const src = o.own && typeof o.own === "object" ? (o.own as Record<string, unknown>) : {};
    for (const it of ITEMS) {
      const k = src[it.id];
      if (typeof k === "number" && Number.isInteger(k) && k > 0) own[it.id] = k;
    }
    const int = (x: unknown) => (typeof x === "number" && Number.isInteger(x) ? x : null);
    const dye = int(o.dye);
    return {
      day: typeof o.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : "",
      n: Math.min(LIMIT + 1, Math.max(0, int(o.n) ?? 0)),
      own,
      dye: dye !== null && dye >= 0 && dye < 8 ? dye : -1,
      total: Math.max(0, int(o.total) ?? 0),
    };
  } catch {
    return EMPTY;
  }
}

function makeView(c: Cap): View {
  const today = todayKey();
  const limit = limitToday();
  return { ready: true, today, left: c.day === today ? Math.max(0, limit - c.n) : limit, limit, cap: c };
}

function getView(): View {
  if (!view) {
    cap = readCap();
    view = makeView(cap);
  }
  return view;
}

function notify() {
  for (const f of subs) f();
}

function saveCap(next: Cap) {
  cap = next;
  view = makeView(next);
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは引ける */
  }
  notify();
}

function subscribeCap(f: () => void) {
  subs.add(f);
  // ほかのタブで引いたとき
  const onStorage = (e: StorageEvent) => {
    // ほかのタブで、きょうのおねがいをかなえた（v0.37.0）：ひみつの記録の読み直し（secret-store.ts）が終わってから、回数を数え直す
    if (e.key === "muchu-secret") {
      window.setTimeout(() => {
        if (!view) return;
        const next = makeView(cap ?? readCap());
        if (next.limit === view.limit && next.left === view.left) return;
        view = next;
        notify();
      }, 0);
      return;
    }
    if (e.key !== STORE_KEY) return;
    cap = readCap();
    view = makeView(cap);
    notify();
  };
  // 日づけが変わったとき（夜中の 0 時をまたいだ・あとで画面にもどった）は、回数をもどす
  const check = () => {
    if (!view || todayKey() === view.today) return;
    view = makeView(cap ?? readCap());
    notify();
  };
  // きょうのおねがいを、ぜんぶかなえた（v0.37.0）：その場で +1 回
  const off = on((e) => {
    if (e.type !== "mission") return;
    view = makeView(cap ?? readCap());
    notify();
  });
  const tick = window.setInterval(check, 30_000);
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", check);
  return () => {
    subs.delete(f);
    off();
    window.clearInterval(tick);
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", check);
  };
}

const useCap = () => useSyncExternalStore(subscribeCap, getView, () => SERVER_VIEW);

/** 今日の回数をもどす（開発のときの ?hsCapsule=reset だけ） */
function resetToday() {
  saveCap({ ...(cap ?? readCap()), day: todayKey(), n: 0 });
}

/* ───── 押したとき・タイマーの中だけで呼ぶ道具（乱数・日づけ・画面の設定） ───── */

const randInt = (n: number) => Math.floor(Math.random() * n);
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 1 回ぶんの結果 */
type Pull = {
  /** ITEMS の番号 */
  i: number;
  /** カプセルの色（0〜7） */
  color: number;
  fresh: boolean;
  /** 持っている数（これで何こめか） */
  count: number;
  /** これまでに引いた回数（これで何回目か） */
  no: number;
  ownedBefore: number;
  ownedAfter: number;
  /** 今日あと何回 */
  left: number;
  /** 引く前のバンダナの色（開くまでは、ずかんを前の色のままにする） */
  dyeBefore: number;
};

/** 中身を選ぶ（★ 70%・★★ 25%・★★★ 5%。その中の半分は、持っていないものから） */
function drawItem(own: Readonly<Record<string, number>>) {
  const r = Math.random() * 100;
  const rank: Rank = r < 70 ? 1 : r < 95 ? 2 : 3;
  const pool = ITEMS.filter((x) => x.rank === rank).map((x) => x.no - 1);
  const fresh = pool.filter((i) => !own[ITEMS[i].id]);
  const list = fresh.length && Math.random() < 0.5 ? fresh : pool;
  return list[randInt(list.length)];
}

/** 1 回引く（記録はここで残す。開くまでのあいだに画面を閉じても、出たものは残る）。今日はもう引けないときは null */
function takePull(lastColor: number): Pull | null {
  const today = todayKey();
  const c = cap ?? readCap();
  const used = c.day === today ? c.n : 0;
  const limit = limitToday();
  if (used >= limit) return null;
  const i = drawItem(c.own);
  const it = ITEMS[i];
  // 続けて同じ色のカプセルは出さない
  let color = randInt(8);
  if (color === lastColor) color = (color + 1 + randInt(7)) % 8;
  const had = c.own[it.id] ?? 0;
  const ownedBefore = ITEMS.filter((x) => c.own[x.id]).length;
  const next: Cap = { day: today, n: used + 1, own: { ...c.own, [it.id]: had + 1 }, dye: it.id === "dyed" ? color : c.dye, total: c.total + 1 };
  saveCap(next);
  return { i, color, fresh: had === 0, count: had + 1, no: next.total, ownedBefore, ownedAfter: ownedBefore + (had === 0 ? 1 : 0), left: limit - next.n, dyeBefore: c.dye };
}

/* ───── 機械のドット絵（72×60 のマス。木のカウンターの上に、ガラスの丸い頭・赤い胴・ハンドル・取り出し口・受け皿） ───── */

const MW = 72;
const MH = 60;
/** 機械の色（0〜7 は 8 色のカプセル、C は style の color） */
const MPAL: Record<string, string> = {
  k: INK,
  w: "#ffffff",
  l: "#c9d3e6",
  m: "#8a93ab",
  d: "#3b3f4f",
  R: "#e2453c",
  Q: "#b2322a",
  P: "#f58b82",
  G: "#dff3fd",
  y: "#f7d03a",
  C: "currentColor",
  ...Object.fromEntries(DYES.map((c, i) => [String(i), c])),
};
type Grid = string[][];
const blank = (): Grid => Array.from({ length: MH }, () => Array<string>(MW).fill("."));
const put = (g: Grid, x: number, y: number, c: string) => {
  if (y >= 0 && y < MH && x >= 0 && x < MW) g[y][x] = c;
};
const box = (g: Grid, x0: number, y0: number, x1: number, y1: number, c: string) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(g, x, y, c);
};
const stamp = (g: Grid, x0: number, y0: number, rows: Rows, map: Record<string, string> = {}) =>
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== "." && put(g, x0 + x, y0 + y, map[ch] ?? ch)));
const far = (x: number, y: number, cx: number, cy: number) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
const rowsOf = (g: Grid): Rows => g.map((r) => r.join(""));
/** ガラスの丸（まん中と半径）・ハンドルのまん中 */
const DOME = { x: 21, y: 18, r: 14.5 };
const KNOB = { x: 21, y: 39 };

/** 動かない所 */
function machineRows(): Rows {
  const g = blank();
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (far(x, y, DOME.x, DOME.y) <= DOME.r) g[y][x] = "G";
  // てっぺんのふた
  box(g, 17, 2, 24, 4, "R");
  box(g, 18, 1, 23, 1, "R");
  box(g, 18, 2, 19, 2, "P");
  box(g, 17, 4, 24, 4, "Q");
  // ガラスと胴のあいだの輪
  box(g, 7, 29, 34, 31, "d");
  box(g, 7, 29, 34, 29, "m");
  // 胴（左上が明るく、右下がこい）
  box(g, 5, 32, 36, 53, "R");
  box(g, 5, 32, 36, 32, "P");
  box(g, 5, 33, 5, 53, "P");
  box(g, 35, 33, 36, 53, "Q");
  box(g, 5, 53, 36, 53, "Q");
  for (const [x, y] of [
    [5, 32],
    [36, 32],
    [5, 53],
    [36, 53],
  ])
    g[y][x] = ".";
  // 台
  box(g, 3, 55, 38, 56, "d");
  box(g, 3, 55, 38, 55, "m");
  // まわりに 1 マスのふち
  const base = g.map((r) => [...r]);
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      if (base[y][x] !== ".") continue;
      if (
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => (base[y + dy]?.[x + dx] ?? ".") !== ".")
      )
        g[y][x] = "k";
    }
  // ハンドルの丸（銀色。左上が光る）
  for (let y = 30; y < 50; y++)
    for (let x = 10; x < 34; x++) {
      const d = far(x, y, KNOB.x, KNOB.y);
      const s = x + 0.5 - KNOB.x + (y + 0.5 - KNOB.y);
      if (d <= 6.6 && d > 5.6) g[y][x] = "k";
      else if (d <= 5.6) g[y][x] = s < -3.5 ? "w" : s > 4 ? "m" : "l";
    }
  // コインを入れる所
  box(g, 8, 36, 12, 44, "k");
  box(g, 9, 37, 11, 43, "l");
  box(g, 10, 38, 10, 42, "d");
  // 星のシール
  stamp(g, 28, 37, ["..y..", ".yyy.", "yyyyy", ".yyy.", ".y.y."]);
  // 取り出し口（とうめいのふたの奥が暗い）
  box(g, 14, 47, 27, 52, "k");
  box(g, 15, 48, 26, 51, "d");
  box(g, 15, 48, 26, 49, "m");
  box(g, 15, 48, 26, 48, "l");
  // ガラスのふち（胴の輪の上には描かない）
  for (let y = 0; y < 30; y++)
    for (let x = 0; x < MW; x++) {
      const d = far(x, y, DOME.x, DOME.y);
      if (d > DOME.r && d <= DOME.r + 1.05 && g[y][x] === ".") g[y][x] = "k";
    }
  // 受け皿（カウンターの右）
  box(g, 49, 53, 65, 53, "k");
  box(g, 48, 54, 66, 54, "k");
  box(g, 49, 54, 65, 54, "w");
  box(g, 49, 55, 65, 55, "k");
  box(g, 50, 55, 64, 55, "l");
  box(g, 50, 56, 64, 56, "k");
  return rowsOf(g);
}

/** ガラスの中のカプセル（ガラスの丸の内側だけ） */
const MINI: Rows = [".kkkk.", "kwCCCk", "kCCCCk", "kkkkkk", "kwwwlk", ".kkkk."];
function pileRows(): Rows {
  const g = blank();
  const spots = [
    [7, 24, 0],
    [13, 25, 3],
    [19, 24, 6],
    [25, 25, 1],
    [31, 24, 4],
    [10, 20, 7],
    [16, 20, 2],
    [22, 19, 5],
    [28, 20, 0],
    [13, 15, 4],
    [20, 14, 3],
    [26, 15, 6],
    [17, 10, 1],
  ];
  for (const [x, y, c] of spots) stamp(g, x, y, MINI, { C: String(c) });
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (far(x, y, DOME.x, DOME.y) > DOME.r - 0.6 || y >= 29) g[y][x] = ".";
  return rowsOf(g);
}

/** ガラスの光（中のカプセルの上に重ねる） */
function shineRows(): Rows {
  const g = blank();
  for (let y = 0; y < 30; y++)
    for (let x = 0; x < MW; x++) {
      const dx = x + 0.5 - DOME.x;
      const dy = y + 0.5 - DOME.y;
      const d = Math.hypot(dx, dy);
      const a = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (d > 10.4 && d <= 11.6 && a > -165 && a < -115) g[y][x] = "w";
    }
  put(g, 10, 11, "w");
  put(g, 31, 22, "w");
  put(g, 32, 21, "w");
  return rowsOf(g);
}

/** ハンドルの棒（k こま目。45° ずつ。はしに黄色のつまみ） */
function crankRows(k: number): Rows {
  const g = blank();
  const a = (k * Math.PI) / 4;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  for (let y = 30; y < 50; y++)
    for (let x = 10; x < 34; x++) {
      const px = x + 0.5 - KNOB.x;
      const py = y + 0.5 - KNOB.y;
      const along = px * ux + py * uy;
      const perp = Math.abs(-px * uy + py * ux);
      if (perp < 1.05 && Math.abs(along) <= 4.6) g[y][x] = "d";
      if (perp < 1.3 && along > 2.2 && along <= 5) g[y][x] = "y";
    }
  return rowsOf(g);
}

/** 出てくるカプセル（10×10。上が色、下が白。まん中の線で 2 つに分かれる） */
const CAPSULE: Rows = ["...kkkk...", ".kkCCCCkk.", ".kCwCCCCk.", "kCwCCCCCCk", "kCCCCCCCCk", "kkkkkkkkkk", "kwwwwwwwlk", ".kwwwwwlk.", ".kkwwllkk.", "...kkkk..."];

type Paths = readonly { fill: string; d: string }[];
/** 横に続く同じ色のマスを 1 つの四角にし、色ごとに 1 本の path にまとめる（sprites.tsx と同じやり方。色は MPAL） */
function toPaths(rows: Rows): Paths {
  const by = new Map<string, string>();
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let n = 1;
      while (x + n < row.length && row[x + n] === c) n++;
      const f = MPAL[c];
      if (c !== "." && f) by.set(f, `${by.get(f) ?? ""}M${x} ${y}h${n}v1h-${n}z`);
      x += n;
    }
  });
  return [...by].map(([fill, d]) => ({ fill, d }));
}
const M_BODY = toPaths(machineRows());
const M_PILE = toPaths(pileRows());
const M_SHINE = toPaths(shineRows());
const M_CRANK = Array.from({ length: 8 }, (_, k) => toPaths(crankRows(k)));
const CAP_TOP = toPaths(CAPSULE.slice(0, 6));
const CAP_BOT = toPaths(CAPSULE.slice(5));

function Draw({ p }: { p: Paths }) {
  return (
    <>
      {p.map((x) => (
        <path key={x.fill} fill={x.fill} d={x.d} />
      ))}
    </>
  );
}

/** 出てくるカプセル（受け皿の上。上と下に分かれる） */
function Capsule({ color, className }: { color: string; className?: string }) {
  return (
    <g transform="translate(52 45)" style={{ color }} className={className}>
      <g className="hs-cp-fly">
        <g className="hs-cp-wob">
          <g className="hs-cp-top">
            <Draw p={CAP_TOP} />
          </g>
          <g transform="translate(0 5)">
            <Draw p={CAP_BOT} />
          </g>
        </g>
      </g>
    </g>
  );
}

/** ずかん・結果のマスの中の絵（幅は絵のマスの数で決める） */
function Art({ it, dye }: { it: Item; dye: number }) {
  return <Pixels rows={it.rows} size={64} style={{ width: `${it.pct}%`, color: tintOf(it, dye) }} />;
}

/* ───── 時間（ミリ秒） ───── */
/** ハンドル 1 こま（8 こまで 1 回転） */
const FRAME_MS = 110;
const TURN_MS = FRAME_MS * 8;
/** 取り出し口から受け皿まで（CSS の hs-cp-fly と同じ） */
const DROP_MS = 620;
/** 1 回ゆれる（★ の数だけゆれる。CSS の hs-cp-wob と同じ） */
const SHAKE_MS = 320;

type Phase = "idle" | "turn" | "drop" | "shake" | "done";

export function SecretCapsule() {
  const v = useCap();
  const [phase, setPhase] = useState<Phase>("idle");
  /** ハンドルのこま（0〜7） */
  const [frame, setFrame] = useState(0);
  const [res, setRes] = useState<Pull | null>(null);
  /** ずかんで選んでいるもの（くわしく見る） */
  const [pick, setPick] = useState<string | null>(null);
  /** 今日はもう引けないのに押した回数（札をゆらす動きを、始めからにする） */
  const [nope, setNope] = useState(0);
  const [said, setSaid] = useState("");
  const timers = useRef<number[]>([]);
  const lastColor = useRef(-1);
  const detailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ts = timers.current;
    return () => {
      for (const t of ts) window.clearTimeout(t);
    };
  }, []);

  // 開発のときだけ：?hsCapsule=reset で、今日の回数をもどす（ためすため。本番では効かない）
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    if (new URLSearchParams(window.location.search).get("hsCapsule") === "reset") resetToday();
  }, []);

  // きょうのおねがい「夢中カプセルを引く」（v0.37.0）：きょう、もう引いていたら（おねがいができる前・ほかのタブで）、かなえたことにする。
  // 3 回とも引いたあとに、このおねがいが出ても、かなえられなくならないように
  const pulledToday = v.ready && v.cap.day === v.today && v.cap.n > 0;
  useEffect(() => {
    if (pulledToday) track("capsule");
  }, [pulledToday, v.today]);

  const later = (ms: number, f: () => void) => {
    timers.current.push(window.setTimeout(f, ms));
  };

  /** 開いた（記録はもう残っている。ひみつ・知らせ・音・読み上げ） */
  const finish = (p: Pull, sound: boolean) => {
    const it = ITEMS[p.i];
    setPhase("done");
    unlock("capsule");
    if (p.ownedAfter >= HALF) unlock("zukan");
    const complete = p.ownedAfter === TOTAL && p.ownedBefore < TOTAL;
    if (complete) emit({ type: "toast", title: "ずかん、コンプリート！", sub: `${TOTAL} こ、ぜんぶそろいました。あの日の思い出を、ありがとう！`, color: "#f7d03a" });
    if (sound) {
      playNote({ n: 12, kind: "pop", v: 0.4 });
      if (it.rank === 1) playNote({ n: 7, kind: "bell", v: 0.4 }, undefined, undefined, 0.08);
      else if (it.rank === 2) [4, 7, 12].forEach((x, k) => playNote({ n: x, kind: "bell", v: 0.32 }, undefined, undefined, 0.08 + k * 0.09));
      else {
        [0, 4, 7, 12, 16, 19].forEach((x, k) => playNote({ n: x, kind: "box", v: 0.32 }, undefined, undefined, 0.06 + k * 0.06));
        [16, 19, 24].forEach((x) => playNote({ n: x, kind: "bell", v: 0.24 }, undefined, undefined, 0.5));
      }
      if (p.fresh) [19, 24].forEach((x, k) => playNote({ n: x, kind: "chip", v: 0.14 }, undefined, undefined, 0.45 + k * 0.08));
      if (complete) [0, 2, 4, 5, 7, 9, 11, 12].forEach((x, k) => playNote({ n: x + 12, kind: "box", v: 0.3 }, undefined, undefined, 0.95 + k * 0.07));
    }
    setSaid(
      `${p.no} 回目のカプセル。${IRO[p.color]}のカプセルから、${it.name}が出ました。${RANKS[it.rank].name}。${p.fresh ? "はじめて！" : `もう持っている（${p.count} こめ）。`}${descOf(it, it.id === "dyed" ? p.color : -1)} ずかんは ${p.ownedAfter} / ${TOTAL}。${
        getView().left > 0 ? `きょうは あと ${getView().left} 回。` : "きょうは、おしまい。また明日（あしたの 0 時から）。"
      }${complete ? "ずかん、コンプリート！" : ""}`,
    );
  };

  const pull = () => {
    if (phase !== "idle" && phase !== "done") return;
    primeAudio();
    const sound = getSaved().sound;
    const p = takePull(lastColor.current);
    if (!p) {
      setNope((x) => x + 1);
      const v0 = getView();
      setSaid(`きょうの ${v0.limit} 回は、おしまいです。また明日（あしたの 0 時から）引けます。${v0.limit === LIMIT ? "きょうのおねがいを 3 つかなえると、もう 1 回引けます。" : ""}`);
      if (sound) playNote({ n: -12, kind: "pop", v: 0.22 });
      return;
    }
    lastColor.current = p.color;
    // きょうのおねがい「夢中カプセルを引く」（v0.37.0）
    track("capsule");
    setRes(p);
    setSaid("");
    if (reducedMotion()) {
      finish(p, sound);
      return;
    }
    const rank = ITEMS[p.i].rank;
    setPhase("turn");
    setFrame(0);
    // ハンドル：1 こまごとにカリッ
    if (sound) playNote({ n: -12, kind: "chip", v: 0.13 });
    for (let k = 1; k <= 8; k++)
      later(k * FRAME_MS, () => {
        setFrame(k % 8);
        if (sound && k < 8) playNote({ n: k % 2 ? -10 : -12, kind: "chip", v: 0.13 });
      });
    // コロン（取り出し口から出て、受け皿ではねる）
    later(TURN_MS, () => {
      setPhase("drop");
      if (sound) {
        playNote({ n: -5, kind: "pop", v: 0.34 });
        playNote({ n: 0, kind: "pop", v: 0.22 }, undefined, undefined, 0.45);
        playNote({ n: 4, kind: "pop", v: 0.12 }, undefined, undefined, 0.55);
      }
    });
    // カタカタ（★ の数だけ）
    later(TURN_MS + DROP_MS, () => {
      setPhase("shake");
      if (sound)
        for (let j = 0; j < rank; j++) {
          playNote({ n: 7 + j * 2, kind: "chip", v: 0.1 }, undefined, undefined, j * (SHAKE_MS / 1000));
          playNote({ n: 9 + j * 2, kind: "chip", v: 0.08 }, undefined, undefined, j * (SHAKE_MS / 1000) + 0.15);
        }
    });
    later(TURN_MS + DROP_MS + rank * SHAKE_MS, () => finish(p, sound));
  };

  /** ずかんのマスを押した（もう一度押すと閉じる） */
  const choose = (id: string) => {
    setPick((cur) => (cur === id ? null : id));
    if (getSaved().sound) {
      primeAudio();
      playNote({ n: 12, kind: "pop", v: 0.2 });
    }
    later(40, () => detailRef.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }));
  };

  const busy = phase === "turn" || phase === "drop" || phase === "shake";
  const it = res ? ITEMS[res.i] : null;
  const cur = it && res ? { it, res } : null;
  // 開くまでは、出たものをずかんに出さない（数もふやさない・バンダナの色も前のまま）
  const countOf = (id: string) => (v.cap.own[id] ?? 0) - (busy && it?.id === id ? 1 : 0);
  const dye = busy && it?.id === "dyed" && res ? res.dyeBefore : v.cap.dye;
  const owned = ITEMS.filter((x) => countOf(x.id) > 0).length;
  const out = v.ready && v.left === 0;
  const newId = phase === "done" && res?.fresh && it ? it.id : null;
  const picked = pick ? ITEMS.find((x) => x.id === pick && countOf(x.id) > 0) : undefined;
  const label = busy ? "引いています…" : out ? "きょうは、おしまい" : res ? "もう一度引く" : "カプセルを引く";

  return (
    <section className="hm-sec hs-cp" aria-labelledby="hs-cp-h">
      <div className="hm-wrap">
        <h2 id="hs-cp-h" className="hm-h2 px-title">
          夢中カプセル
        </h2>
        <p className="hm-lead">
          <span className="keep">1 日 3 回、</span>
          <span className="keep">カプセルが引けます</span>
          <span className="keep">（きょうのおねがいを</span>
          <span className="keep">かなえた日は 4 回）。</span>{" "}
          <span className="keep">あの日のドット絵を集めて、</span>
          <span className="keep">ずかんをうめよう。</span>
        </p>

        <div className="hs-cp-card">
          <div
            className={`hs-cp-stage is-${phase}${it ? ` is-r${it.rank}` : ""}${out && !busy ? " is-out" : ""}`}
            style={{ "--n": it?.rank ?? 1 } as CSSProperties}
            aria-hidden="true"
          >
            <div className="hs-cp-scene">
              {/* 中身のうしろの光（めずらしいものは、ゆれているあいだから、カプセルが光る） */}
              {cur && (phase === "done" || (phase === "shake" && cur.it.rank > 1)) && <span key={`r${cur.res.no}`} className="hs-cp-rays" />}
              <svg className="hs-cp-svg" viewBox={`0 0 ${MW} ${MH}`} shapeRendering="crispEdges">
                {/* 木のカウンター（左右は、画面のはしまでのばす） */}
                <rect x={-600} y={57} width={MW + 1200} height={1} fill={INK} />
                <rect x={-600} y={58} width={MW + 1200} height={1} fill="#d9ae6c" />
                <rect x={-600} y={59} width={MW + 1200} height={4} fill="#a8743a" />
                <Draw p={M_BODY} />
                <g className="hs-cp-pile">
                  <Draw p={M_PILE} />
                </g>
                <Draw p={M_SHINE} />
                <Draw p={M_CRANK[frame]} />
                {/* 引く前：受け皿に、白い「？」のカプセル */}
                {phase === "idle" && <Capsule color="#ffffff" className="hs-cp-ghost" />}
                {cur && phase !== "idle" && phase !== "turn" && <Capsule key={cur.res.no} color={DYES[cur.res.color]} />}
                {phase === "done" && cur && (
                  <g key={`i${cur.res.no}`}>
                    <g className="hs-cp-item">
                      <g transform={`translate(${57 - cur.it.w / 2} ${49 - cur.it.h})`}>
                        <Pixels rows={cur.it.rows} size={cur.it.w} style={{ color: tintOf(cur.it, cur.it.id === "dyed" ? cur.res.color : dye) }} />
                      </g>
                    </g>
                    {[
                      [43, 19, 7],
                      [62, 14, 8],
                      [65, 37, 6],
                    ].map(([x, y, s], k) => (
                      <g key={k} transform={`translate(${x} ${y})`}>
                        <g className="hs-cp-sp" style={{ "--k": k } as CSSProperties}>
                          <Pixels rows={SPRITES.sparkle} size={s} />
                        </g>
                      </g>
                    ))}
                  </g>
                )}
              </svg>
              {phase === "idle" && <span className="hs-cp-say is-q">？</span>}
              {phase === "turn" && <span className="hs-cp-say is-gacha">ガチャ ガチャ</span>}
              {phase === "drop" && <span className="hs-cp-say is-koron">コロン</span>}
              {phase === "shake" && cur && <span className="hs-cp-say is-doki">{cur.it.rank === 3 ? "！？" : cur.it.rank === 2 ? "！" : "…"}</span>}
              {phase === "done" && cur && (
                <span key={`p${cur.res.no}`} className="hs-cp-say is-pon">
                  ポン！
                </span>
              )}
              {out && !busy && (
                <span key={`s${nope}`} className={nope ? "hs-cp-sign is-nope" : "hs-cp-sign"}>
                  きょうは
                  <br />
                  おしまい
                </span>
              )}
              {/* 機械のハンドルを押しても引ける（キーボードでは下のボタン） */}
              <span className="hs-cp-hit" onClick={pull} />
            </div>
          </div>

          <div className="hs-cp-body">
            {busy ? (
              <>
                <p className="hs-cp-kicker">なにが出るかな…</p>
                <p className="hs-cp-wait" aria-hidden="true">
                  {phase === "turn" ? "ガチャ、ガチャ…" : phase === "drop" ? "コロン！" : "ドキドキ…"}
                </p>
              </>
            ) : phase === "done" && cur ? (
              <>
                <p className="hs-cp-kicker">
                  <i className="hs-cp-dot" style={{ "--c": DYES[cur.res.color] } as CSSProperties} aria-hidden="true" />
                  <span>{`${cur.res.no} 回目のカプセル`}</span>
                  {cur.res.fresh ? <span className="hs-cp-new">はじめて！</span> : <span className="hs-cp-dup">{`もう持っている（${cur.res.count} こめ）`}</span>}
                </p>
                <div className="hs-cp-got">
                  <span className={`hs-cp-tile is-r${cur.it.rank}`}>
                    <Art it={cur.it} dye={cur.it.id === "dyed" ? cur.res.color : dye} />
                  </span>
                  <div className="hs-cp-got-b">
                    <p className="hs-cp-name">{cur.it.name}</p>
                    <p className={`hs-cp-rank is-r${cur.it.rank}`}>
                      <span aria-hidden="true">{RANKS[cur.it.rank].stars} </span>
                      {RANKS[cur.it.rank].name}
                    </p>
                  </div>
                </div>
                <p className="hs-cp-msg">
                  <Phrases text={descOf(cur.it, cur.it.id === "dyed" ? cur.res.color : dye)} />
                </p>
              </>
            ) : (
              <>
                <p className="hs-cp-kicker">なにが出るかな？</p>
                <p className="hs-cp-msg">
                  <span className="keep">ハンドルを回すと、</span>
                  <span className="keep">カプセルが 1 つ出てきます。</span>{" "}
                  <span className="keep">中には、あの日の思い出の</span>
                  <span className="keep">ドット絵が入っています。</span>
                </p>
              </>
            )}
            <div className="hs-cp-bar">
              <button
                type="button"
                className={out && !busy ? "hm-btn hs-cp-go is-out" : "hm-btn hm-btn--main hs-cp-go"}
                onClick={pull}
                aria-disabled={busy || out}
                aria-describedby="hs-cp-left"
              >
                {label}
              </button>
              <p id="hs-cp-left" className="hs-cp-left">
                <span>
                  {!v.ready ? (
                    "1 日 3 回まで"
                  ) : v.left > 0 ? (
                    <>
                      きょうは あと <b>{v.left}</b> 回
                    </>
                  ) : (
                    "また明日（あしたの 0 時から）"
                  )}
                </span>
                {v.ready && (
                  <span className="hs-cp-pips" aria-hidden="true">
                    {/* 引いた分は左から消える（おねがいで ふえた 1 回＝右はしの金のふちが、最後まで残る） */}
                    {[0, 2, 5, 3].slice(0, v.limit).map((c, k) => (
                      <i key={c} className={[k >= v.limit - v.left ? "is-on" : "", k === LIMIT ? "is-bonus" : ""].filter(Boolean).join(" ") || undefined} style={{ "--c": DYES[c] } as CSSProperties} />
                    ))}
                  </span>
                )}
              </p>
              {out && v.limit === LIMIT && (
                <p className="hs-cp-more">
                  <a href="#hs-ms-h" onClick={(e) => jumpTo(e, "#hs-ms-h")}>
                    きょうのおねがい
                  </a>
                  <span className="keep">を 3 つかなえると、</span>
                  <span className="keep">もう 1 回引けます</span>
                </p>
              )}
            </div>
          </div>
        </div>

        <div className={owned === TOTAL ? "hs-cp-zk is-all" : "hs-cp-zk"}>
          <div className="hs-cp-zk-top">
            <h3 className="hs-cp-zk-t">ずかん</h3>
            <p className="hs-cp-zk-n">
              <b>{owned}</b> / {TOTAL}
            </p>
          </div>
          <div className="hs-cp-zk-bar" role="progressbar" aria-label="ずかんの、集まったドット絵" aria-valuemin={0} aria-valuemax={TOTAL} aria-valuenow={owned}>
            <i style={{ width: `${(owned / TOTAL) * 100}%` }} />
            <b aria-hidden="true" />
          </div>
          <p className="hs-cp-zk-next">
            {owned >= TOTAL ? "コンプリート！ あの日の思い出が、ぜんぶそろいました。" : owned >= HALF ? `半分そろった！ あと ${TOTAL - owned} こで、コンプリート。` : `あと ${HALF - owned} こで、ずかんの半分。`}
          </p>
          <ul className="hs-cp-grid">
            {ITEMS.map((x) => {
              const n = countOf(x.id);
              const star =
                x.rank > 1 ? (
                  <span className={`hs-cp-star is-r${x.rank}`} aria-hidden="true">
                    {RANKS[x.rank].stars}
                  </span>
                ) : null;
              return (
                <li key={x.id} className={`${n > 0 ? "is-got" : "is-none"}${newId === x.id ? " is-new" : ""}`}>
                  {n > 0 ? (
                    <button type="button" className="hs-cp-cell" aria-pressed={pick === x.id} aria-controls="hs-cp-detail" onClick={() => choose(x.id)}>
                      <span className="hs-cp-art">
                        <Art it={x} dye={dye} />
                        {star}
                        {n > 1 && <span className="hs-cp-x">{`×${n}`}</span>}
                        {newId === x.id && <span className="hs-cp-newtag">NEW</span>}
                      </span>
                      <span className="hs-cp-cn">{x.name}</span>
                      <span className="sr-only">{`（${RANKS[x.rank].name}・${n} こ）`}</span>
                    </button>
                  ) : (
                    <div className="hs-cp-cell">
                      <span className="hs-cp-art">
                        <Art it={x} dye={dye} />
                        {star}
                      </span>
                      <span className="hs-cp-cn" aria-hidden="true">
                        ？？？
                      </span>
                      <span className="sr-only">{`${x.no} 番：未入手（${RANKS[x.rank].name}）`}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div ref={detailRef} id="hs-cp-detail" className={picked ? "hs-cp-detail" : "hs-cp-detail is-empty"} aria-live="polite">
            {picked ? (
              <>
                {/* 上に絵と名前、下に文（狭い画面でも、文が細くならないように） */}
                <div className="hs-cp-detail-h">
                  <span className={`hs-cp-tile is-r${picked.rank}`}>
                    <Art it={picked} dye={dye} />
                  </span>
                  <div className="hs-cp-detail-b">
                    <p className="hs-cp-dno">
                      <span>{`No.${picked.no}`}</span>
                      <span className={`hs-cp-rank is-r${picked.rank}`}>
                        <span aria-hidden="true">{RANKS[picked.rank].stars} </span>
                        {RANKS[picked.rank].name}
                      </span>
                    </p>
                    <p className="hs-cp-dname">{picked.name}</p>
                  </div>
                </div>
                <p className="hs-cp-dmsg">
                  <Phrases text={descOf(picked, dye)} />
                </p>
                <p className="hs-cp-dcount">{`${countOf(picked.id)} こ持っている`}</p>
                <button type="button" className="hs-cp-close" onClick={() => setPick(null)} aria-label="閉じる">
                  ×
                </button>
              </>
            ) : owned > 0 ? (
              <p className="hs-cp-hint">持っているドット絵を押すと、くわしく見られます。</p>
            ) : (
              <p className="hs-cp-hint">カプセルを引くと、ここにドット絵が集まります。</p>
            )}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
