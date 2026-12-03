"use client";

/*
 * しろのおでかけ（ひみつのホーム）。v0.45.0（2026-12-03 ユーザー「15 周目も足す」）。
 * おべんとうと もちものを わたすと、しろが 本当の時間で おでかけして、絵はがきと おみやげ（夢中コイン）を 持って帰ってくる。一覧と絵は secret-odekake-art.ts。
 * - おべんとう：おにぎり（ちかく・10 分・むりょう）／サンドイッチ（すこし とおく・1 時間半）／とくべつ べんとう（ずっと とおく・5 時間）。コインを払えてから 出かける。
 *   いちばん はじめの おでかけだけは FIRST_MS（はじめての人が、帰ってくるところまで 見られるように）。早く帰らせる買い物は 作らない。なくなるものも ない
 * - 絵はがきは、出かけるときに きまる（pickCard）。行き先の 8 まいから、FRESH の割合で もっていないものだけから、のこりは ぜんぶから。もちものが合うものは LIKE 倍。
 *   ずっと とおくは、RARE（合う もちもので、もっていない めずらしい絵はがきがあれば RARE_LIKE）の割合で めずらしい 4 まいから。出ないまま SURE 回 行ったら、つぎは かならず
 * - 出かけたとき track("odekake")・spendCoins（おべんとうの ねだん）。絵はがきを ひらいたとき addCoins（おみやげ。はじめての絵はがきは +NEW_COIN）、GOAL 種類 あつめたら unlock("odekake")。
 *   ひらく・出かけるときは、その場で localStorage を読み直す（2 つのタブで押しても、1 回だけ）。先に記録を書いて、あとで コインを足す
 * - 帰ってきた知らせ（toast）：開いたときに 帰っていたら 1 回。開いているあいだに 帰ってきたときも、この章が見えていなければ 1 回。画面が見えていて、演出（.hs-open）が出ていないときだけ
 * - 端末の時計が もどったとき（いま < 出かけた時刻）は、帰ってきたことにする（SLIP ミリ秒までの ずれは、そのまま）
 * - タイマーは 1 つ（おでかけ中で この章が近くにあるあいだ 1 秒ごと・おでかけ中 15 秒ごと・ふだん 1 分ごと。タブが かくれているあいだは 止める）
 * - アルバムは、ひらいたときだけ 組み立てる。絵は、いまの しろの服で 描き直す。画像の保存は しろのおきがえと同じ（スマホは「共有」→ できなければ 長押し。パソコンはファイル）
 * - 記録は、その端末の localStorage の muchu-odekake（type Rec）にだけ。読めない・書けないブラウザでも、この画面のあいだは遊べる
 * - 音（［音を出す］の人だけ）：えらぶ・出かける・ひらく・ほぞん。動きを減らす設定：歩かない・ゆれない・めくれない
 * - 手元（next dev）だけ：window.__muchuOdekake（下の DEV）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { CARDS, cardOf, drawCard, drawHome, ENVELOPE, HOME_H, HOME_W, iconOf, ITEMS, LUNCHES, ZONES, type Card, type ItemId, type LunchId } from "./secret-odekake-art";
import { DressedShiro, DYES, figureOf, getCloset, useCloset, type Look } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, emit, getSaved, primeAudio, spendCoins, todayKey, track, unlock, useCoins } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-odekake.css";

/** いちばん はじめの おでかけの長さ・歩いていく長さ（CSS の hs-od-walk と同じ）・時計の ずれを ゆるす長さ（ミリ秒） */
const [FIRST_MS, WALK_MS, SLIP] = [40_000, 2600, 2000];
/** はじめての絵はがきの おまけ（コイン）・ひみつになる まい数 */
const [NEW_COIN, GOAL] = [3, 8];
/** 絵はがきの きめ方（pickCard） */
const [FRESH, LIKE, RARE, RARE_LIKE, SURE] = [0.7, 4, 0.12, 0.3, 6];
const FILE = "muchu-ehagaki.png";

/* ───── 小さな道具（時刻・乱数・画面の設定は、ここだけ） ───── */

/** 手元で確かめるときだけ：時計を ずらす */
let shift = 0;
const realNow = () => Date.now() + shift;
const stamp = () => performance.now();
const rnd = () => Math.random();
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0 からの半音）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const lunchOf = (id: unknown) => LUNCHES.find((x) => x.id === id);
const itemOf = (id: unknown) => ITEMS.find((x) => x.id === id);
const coinText = (n: number) => `${n}\u00a0コイン`;
/** まとまりごとに折り返す文（「|」で区切る。「| 」は、あいだを あける） */
const Keep = ({ text }: { text: string }) => text.split("|").flatMap((w) => [w[0] === " " ? " " : "", <span key={w} className="keep">{w.trim()}</span>]);
/** "2026-12-08" → "2026 年 12 月 8 日" */
const dateText = (d: string) => `${d.slice(0, 4)}\u00a0年 ${Number(d.slice(5, 7))}\u00a0月 ${Number(d.slice(8, 10))}\u00a0日`;
const altOf = (c: Card) => `絵はがき「${c.name}」：${c.pic}`;

/* ───── 記録（localStorage の muchu-odekake）と 時計 ───── */

/** left は 出かけた時刻・back は 帰ってくる時刻（どちらもミリ秒）・card は もらえる絵はがき・seed は たよりの えらび方 */
type Trip = { lunch: LunchId; item: ItemId; left: number; back: number; card: string; seed: number };
/** n は もらった まい数・day と item は さいごに もらったときの 日づけ（YYYY-MM-DD）と もちもの */
type Got = { n: number; day: string; item: ItemId };
/** trips は おでかけした回数・sinceRare は めずらしい絵はがきが出ないまま「ずっと とおく」へ行った回数 */
type Rec = { v: 1; trip: Trip | null; got: Readonly<Record<string, Got>>; trips: number; sinceRare: number };
const KEY = "muchu-odekake";
const START: Rec = { v: 1, trip: null, got: {}, trips: 0, sinceRare: 0 };
let rec: Rec = START;
let loaded = false;
/** 書けなかった（この画面のあいだだけ、覚えている） */
let memory = false;

/** 知らない形・こわれた記録は、分かる所だけ使う */
function clean(v: unknown): Rec {
  const obj = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const int = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 99_999 ? x : 0);
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const o = obj(v);
  const got: Record<string, Got> = {};
  for (const c of CARDS) {
    const g = obj(obj(o.got)[c.id]);
    if (int(g.n)) got[c.id] = { n: int(g.n), day: typeof g.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(g.day) ? g.day : "", item: itemOf(g.item)?.id ?? "none" };
  }
  const t = obj(o.trip);
  const [lunch, left, back] = [lunchOf(t.lunch), num(t.left), num(t.back)];
  const card = lunch && (cardOf(String(t.card)) ?? CARDS.find((c) => c.zone === lunch.zone && !got[c.id]) ?? CARDS.find((c) => c.zone === lunch.zone));
  // 帰ってくる時刻は、そのおべんとうの長さまで（こわれた記録で、ずっと帰ってこない、とならないように）
  const trip = lunch && card && left !== null && back !== null ? { lunch: lunch.id, item: itemOf(t.item)?.id ?? "none", left, back: Math.min(left + lunch.ms, Math.max(left, back)), card: card.id, seed: Math.abs(Math.trunc(num(t.seed) ?? 0)) % 1e9 } : null;
  return { v: 1, trip, got, trips: Math.max(int(o.trips), Object.keys(got).length + (trip ? 1 : 0)), sinceRare: int(o.sinceRare) };
}
function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? clean(JSON.parse(raw)) : START;
  } catch {
    return START;
  }
}

let nowMs = 0;
let pace = 60_000;
let timer = 0;
const subs = new Set<() => void>();
/** 時計を いまに合わせて、画面に知らせる */
function tick() {
  nowMs = realNow();
  for (const f of subs) f();
}
function arm() {
  window.clearInterval(timer);
  timer = subs.size && !document.hidden ? window.setInterval(tick, pace) : 0;
}
function setPace(ms: number) {
  if (ms === pace) return;
  pace = ms;
  arm();
}
function onVisible() {
  if (!document.hidden) tick();
  arm();
}
// ほかのタブで変わったとき（書けなかったときは、この画面で覚えているものを使う）
function onStorage(e: StorageEvent) {
  if ((e.key !== KEY && e.key !== null) || memory) return;
  rec = load();
  tick();
}
function subscribe(f: () => void) {
  subs.add(f);
  if (subs.size === 1) {
    // はずれていたあいだの変わり目を、読み直す
    nowMs = realNow();
    if (loaded && !memory) rec = load();
    arm();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("storage", onStorage);
  }
  return () => {
    subs.delete(f);
    if (subs.size) return;
    arm();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pageshow", onVisible);
    window.removeEventListener("storage", onStorage);
  };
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
    memory = false;
  } catch {
    memory = true;
  }
  tick();
}
/** 押したときに読む記録（ほかのタブの変わり目も、読み直す） */
function fresh(): Rec {
  if (!memory) {
    try {
      window.localStorage.getItem(KEY);
      rec = load();
      loaded = true;
    } catch {
      /* 読めないときは、覚えているものを使う */
    }
  }
  return getRec();
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、はじめの形） */
const useRec = () => useSyncExternalStore(subscribe, getRec, () => START);
/** いまの時刻（サーバーで描くときと、画面が動き出す前は 0） */
const useNow = () => useSyncExternalStore(subscribe, () => (nowMs ||= realNow()), () => 0);

/* ───── おでかけの決まり ───── */

const isBack = (t: Trip, now: number) => now >= t.back || now < t.left - SLIP;

/** 出かけるときに、もらえる絵はがきを きめる */
function pickCard(r: Rec, zone: 0 | 1 | 2, item: ItemId): Card {
  const likes = (c: Card) => c.like.split(" ").includes(item);
  const draw = (pool: readonly Card[], only: boolean) => {
    const news = pool.filter((c) => !r.got[c.id]);
    const from = news.length && (only || rnd() < FRESH) ? news : pool;
    const weight = (c: Card) => (likes(c) ? LIKE : 1);
    let left = rnd() * from.reduce((n, c) => n + weight(c), 0);
    return from.find((c) => (left -= weight(c)) < 0) ?? from[0];
  };
  if (zone === 2) {
    const rare = CARDS.filter((c) => c.zone === 3);
    const news = rare.filter((c) => !r.got[c.id]);
    const sure = news.length > 0 && r.sinceRare >= SURE;
    if (sure || rnd() < (news.some(likes) ? RARE_LIKE : RARE)) return draw(rare, sure);
  }
  return draw(CARDS.filter((c) => c.zone === zone), false);
}

/** 手元（next dev）で確かめるときだけ：finish いますぐ帰る・give 絵はがきを足す・count 回数をかえる・shift 時計を ms ずらす・pick つぎの絵はがき（きめるだけ）・draw 絵はがきを描く */
const DEV =
  process.env.NODE_ENV === "production"
    ? null
    : {
        get: getRec,
        set: (v: unknown) => saveRec(clean(v)),
        reset: () => saveRec(START),
        finish: () => ((r) => r.trip && saveRec({ ...r, trip: { ...r.trip, back: Math.max(r.trip.left, Math.min(r.trip.back, realNow() - 1)) } }))(getRec()),
        give: (id: string, item: ItemId = "none") => saveRec({ ...getRec(), got: { ...getRec().got, [id]: { n: (getRec().got[id]?.n ?? 0) + 1, day: todayKey(), item } } }),
        count: (trips: number, sinceRare: number) => saveRec({ ...getRec(), trips, sinceRare }),
        shift: (ms: number) => {
          shift = ms;
          tick();
        },
        pick: (zone: 0 | 1 | 2, item: ItemId = "none") => pickCard(getRec(), zone, item).id,
        ...{ draw: drawCard, home: drawHome, cards: CARDS, coins: addCoins },
      };

/* ───── ことば ───── */

/** 見ている人の時計の 空（朝 0・昼 1・夕方 2・夜 3）と月 */
function skyOf(now: number): [sky: number, month: number] {
  if (!now) return [1, 6];
  const d = new Date(now);
  const h = d.getHours();
  return [h >= 5 && h < 8 ? 0 : h >= 8 && h < 16 ? 1 : h >= 16 && h < 19 ? 2 : 3, d.getMonth() + 1];
}
const HELLO = ["おはよう！", "どこへ| 行こうかな", "夕やけ、|きれいだね", "夜の| おさんぽ？"];
/** のこりの長さ（"あと 10 分くらい"） */
function leftText(ms: number): string {
  const min = ms / 60_000;
  if (ms <= 0) return "もうすぐ";
  if (min <= 1) return `あと ${Math.ceil(ms / 10_000) * 10}\u00a0秒くらい`;
  if (min <= 55) return `あと ${min < 10 ? Math.ceil(min) : Math.ceil(min / 5) * 5}\u00a0分くらい`;
  const half = Math.max(2, Math.round(min / 30));
  return `あと ${Math.floor(half / 2)}\u00a0時間${half % 2 ? "半" : ""}くらい`;
}
/** 帰ってくる時刻（"午後 5 時半ごろ"。長い おでかけは 30 分、短いものは 5 分に そろえる） */
function clockText(t: Trip): string {
  const step = (t.back - t.left > 3_600_000 ? 30 : 5) * 60_000;
  const d = new Date(Math.round(t.back / step) * step);
  const [h, m] = [d.getHours(), d.getMinutes()];
  const hour = h < 5 ? `夜中の ${h}` : h < 12 ? `午前 ${h}` : h === 12 ? "お昼の 12" : `午後 ${h - 12}`;
  return `${hour}\u00a0時${m === 30 ? "半" : m ? `\u00a0${m}\u00a0分` : ""}ごろ`;
}
/** とちゅうの たより（進みぐあい・ことば） */
const LETTER_LUNCH: Record<LunchId, readonly string[]> = { onigiri: ["おにぎりを ぱくり。うめぼし だった！", "おにぎり、おいしいな。もぐもぐ。"], sand: ["サンドイッチ、シャキシャキ！", "ベンチで サンドイッチを ぱくり。"], bento: ["たこさんウインナー、いただきまーす！", "とくべつ べんとう、ごちそうさま！"] };
const LETTER_ITEM: Record<ItemId, readonly string[]> = { none: ["風が きもちいいよ。", "てくてく、てくてく。"], kasa: ["かさを くるくる まわしてるよ。", "かさの下って、ひみつきちみたい。"], camera: ["カシャッ！ いい写真が とれたよ。", "カメラで パシャパシャ。"], ami: ["ちょうちょに にげられた〜。", "あみの中に、葉っぱが 1\u00a0まい。"], rappa: ["プップー！ ラッパを ふいたよ。", "ラッパの音が、山びこに なったよ。"] };
function letters(t: Trip): readonly (readonly [at: number, text: string])[] {
  const one = (list: readonly string[], k: number) => list[Math.floor(t.seed / k) % list.length];
  return [[0, "いってきまーす！"], [0.14, one(LETTER_LUNCH[t.lunch], 1)], [0.4, one(LETTER_ITEM[t.item], 3)], [0.68, one(["絵はがきを かいているよ。", "この けしき、見せたいな。"], 7)], [0.88, one(["もうすぐ おうちだよ。", "おみやげ、たのしみに していてね。"], 11)]];
}

/* ───── 絵はがき ───── */

/** 絵はがきの絵（いまの服で描く）。later はアルバムの小さな絵（飾り。何ミリ秒あとに描くか＝一度に描いて 止まらないように） */
function Pic({ card, item, later = 0 }: { card: Card; item: ItemId; later?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = useCloset();
  useEffect(() => {
    const draw = () => {
      const x = ref.current?.getContext("2d");
      if (x) drawCard(x, card.id, item, look);
    };
    if (!later) return draw();
    const t = window.setTimeout(draw, later);
    return () => window.clearTimeout(t);
  }, [card, item, look, later]);
  return <canvas ref={ref} className="hs-od-pic" width={120} height={80} {...(later ? { "aria-hidden": true } : { role: "img", "aria-label": altOf(card) })} />;
}
/** 場所の名前（空白の所で折り返す） */
const Place = ({ card }: { card: Card }) => <Keep text={card.name.replace(/ /g, "| ")} />;

/** 保存する画像（canvas。1200 × 1090。ほかの「画像で保存」と同じ 8 色のふち。下に ことばと、しろの切手） */
async function cardBlob(card: Card, item: ItemId, day: string, look: Look, font: string): Promise<Blob> {
  const [W, H, T] = [1200, 1090, 20];
  const [says, foot, date] = [card.say.split("|"), "エンカレ夢中万博　しろのおでかけ", day.replace(/-/g, ".")];
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, card.name + card.say + foot + date), wait(1500)]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const make = (width: number, height: number) => {
    const cv = Object.assign(document.createElement("canvas"), { width, height });
    const x = cv.getContext("2d");
    if (!x) throw new Error("no canvas");
    return [cv, x] as const;
  };
  const [cv, x] = make(W, H);
  const [small, sx] = make(120, 80);
  drawCard(sx, card.id, item, look);
  const box = (c: string, l: number, t: number, w: number, h: number) => {
    x.fillStyle = c;
    x.fillRect(l, t, w, h);
  };
  const text = (s: string, l: number, cy: number, size: number, c: string, max: number) => {
    x.font = `${size}px ${font}`;
    const w = x.measureText(s).width;
    if (w > max) x.font = `${Math.floor((size * max) / w)}px ${font}`;
    Object.assign(x, { textBaseline: "middle", fillStyle: c });
    x.fillText(s, l, cy);
  };
  box("#fffdf6", 0, 0, W, H);
  for (let i = 0; i * T < W; i++) for (const [k, t] of [[i, 0], [i + 4, H - T]]) box(DYES[k % 8], i * T, t, T, T);
  for (let j = 1; (j + 1) * T <= H; j++) for (const [k, l] of [[j + 2, 0], [j + 6, W - T]]) box(DYES[k % 8], l, j * T, T, T);
  box("#1f2547", 54, 54, 1092, 732);
  x.imageSmoothingEnabled = false;
  x.drawImage(small, 60, 60, 1080, 720);
  text(card.name, 66, 846, 66, "#1f2547", 830);
  says.forEach((s, i) => text(s, 66, 918 + i * 52, 40, "#4c3ec9", 830));
  text(`${date}${date && "　"}${foot}`, 66, 1036, 28, "#434a74", 830);
  // しろの切手（ぎざぎざのふち）と 消印
  const [L, TOP, SW, SH] = [948, 818, 182, 204];
  box("#c9d3e6", L, TOP, SW, SH);
  for (let i = 0; i < 13; i++) for (const t of [TOP - 6, TOP + SH - 6]) box("#fffdf6", L + 1 + i * 14, t, 8, 12);
  for (let j = 0; j < 14; j++) for (const l of [L - 6, L + SW - 6]) box("#fffdf6", l, TOP + 8 + j * 14, 12, 8);
  box("#ffffff", L + 8, TOP + 8, SW - 16, SH - 16);
  box(["#b7e6c6", "#b5e2fb", "#fbdcea", "#fff3b0"][card.zone], L + 20, TOP + 20, SW - 40, SH - 40);
  const f = figureOf(look);
  const k = Math.min(6, Math.floor(130 / Math.max(f.box[2] - f.box[0], f.box[3] - f.box[1])));
  x.save();
  x.translate(L + SW / 2 - ((f.box[0] + f.box[2]) / 2) * k, TOP + SH - 36 - f.box[3] * k);
  x.scale(k, k);
  for (const q of [...f.under, ...f.over]) {
    x.fillStyle = q.fill;
    x.fill(new Path2D(q.d));
  }
  x.restore();
  Object.assign(x, { strokeStyle: "rgb(76 62 201 / 70%)", lineWidth: 5 });
  for (const n of [64, 54]) {
    x.beginPath();
    x.arc(L - 2, TOP + 40, n, 0, Math.PI * 2);
    x.stroke();
  }
  x.textAlign = "center";
  if (date) [date.slice(0, 4), date.slice(5)].forEach((s, i) => text(s, L - 2, TOP + 28 + i * 28, 26, "rgb(76 62 201 / 85%)", 90));
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
  for (const c of [cv, small]) c.width = c.height = 0;
  if (!blob) throw new Error("no image");
  return blob;
}

/** ［ほぞんする］（しろのおきがえと同じ：スマホは「共有」から → できなければ画像を大きく見せて長押し。パソコンはファイル） */
function Save({ card, got }: { card: Card; got: Got }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const save = async () => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const h = document.getElementById("hs-od-h");
      const blob = await cardBlob(card, got.item, got.day, getCloset(), (h ? getComputedStyle(h).fontFamily : "") || "sans-serif");
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろのおでかけ" });
          return setSaid("絵はがきを、共有の画面に出しました。");
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      if (touch) {
        setPreview(url);
        return setSaid("絵はがきを出しました。長押しして保存してください。");
      }
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.35, [0, 7, 12], 0.08);
      setSaid(`絵はがきを保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };
  const closePreview = () => {
    setPreview(null);
    btnRef.current?.focus();
  };
  const onKey = (e: ReactKeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") closePreview();
    // Tab は、窓の中のボタン（1 つ）だけ
    if (e.key === "Tab") e.preventDefault();
  };
  return (
    <>
      <button ref={btnRef} type="button" className="hm-btn" aria-busy={busy} onClick={() => void save()}>{busy ? "つくっています…" : "ほぞんする"}</button>
      <p className="hs-od-said" aria-live="polite">{said}</p>
      {preview && (
        <div className="hs-od-over is-top" role="dialog" aria-modal="true" aria-label="保存する絵はがき" tabIndex={-1} onKeyDown={onKey}>
          <div className="hs-od-win">
            {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
            <img src={preview} alt={altOf(card)} />
            <p><Keep text="画像を長押しして、|「写真に保存」などを選んでください。" /></p>
            <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>とじる</button>
          </div>
        </div>
      )}
    </>
  );
}

/** アルバムの中身（ひらいているあいだだけ ある）。押した絵はがきは、窓に大きく */
function Album({ got }: { got: Rec["got"] }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [big, setBig] = useState<string | null>(null);
  const card = cardOf(big ?? undefined);
  const g = card && got[card.id];
  const close = () => {
    setBig(null);
    listRef.current?.querySelector<HTMLElement>(`[data-id="${big}"]`)?.focus();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") close();
    if (e.key !== "Tab") return;
    // Tab は、窓の中のボタンだけを まわる
    const list = [...e.currentTarget.querySelectorAll<HTMLElement>("button")];
    const i = list.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    list[(i + (e.shiftKey ? list.length - 1 : 1)) % list.length]?.focus();
  };
  return (
    <div id="hs-od-album" ref={listRef} className="hs-od-album">
      {ZONES.map((zone, z) => {
        const list = CARDS.filter((c) => c.zone === z);
        return (
          <div key={zone}>
            <h3 className="hs-od-h3">{zone}<small>{`${list.filter((c) => got[c.id]).length}\u00a0/\u00a0${list.length}`}</small></h3>
            <ul>
              {list.map((c, i) => (
                <li key={c.id}>
                  {got[c.id] ? (
                    <button type="button" data-id={c.id} className="hs-od-slot" aria-label={`絵はがき「${c.name}」を 大きく見る`} onClick={() => setBig(c.id)}>
                      <Pic card={c} item={got[c.id].item} later={1 + (z * 8 + i) * 12} />
                      <span><Place card={c} /></span>
                    </button>
                  ) : (
                    <span className="hs-od-slot is-no"><b aria-hidden="true">？</b><span><span className="sr-only">これから。ヒントは </span>{c.hint}</span></span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {card && g && (
        <div className="hs-od-over" role="dialog" aria-modal="true" aria-label={`絵はがき「${card.name}」`} tabIndex={-1} onKeyDown={onKey} onClick={(e) => e.target === e.currentTarget && close()}>
          <div className="hs-od-win">
            <Pic card={card} item={g.item} />
            <p className="hs-od-name"><Place card={card} /></p>
            <p className="hs-od-words">{card.say.split("|").map((s) => <span key={s}>{s}</span>)}</p>
            <p className="hs-od-date"><Keep text={`${g.day && `${dateText(g.day)}に `}もらったよ${g.n > 1 ? `|（${g.n}\u00a0まいめ）` : ""}`} /></p>
            <div className="hs-od-row">
              <Save key={card.id} card={card} got={g} />
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={close}>とじる</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───── 画面 ───── */

/** 進みぐあいの道（くねくね） */
const wayY = (p: number) => 17 - Math.sin(p * Math.PI * 3) * 9;
const WAY = Array.from({ length: 48 }, (_, i) => `${i ? "L" : "M"}${6 + i * 4} ${wayY(i / 47).toFixed(1)}`).join("");
/** いま ひらいた絵はがき（coin は おみやげ・first は はじめての絵はがき） */
type Opened = { id: string; got: Got; coin: number; first: boolean };
/** 知らせを出した おでかけ（出かけた時刻。このページを開いているあいだ） */
let told = 0;

export function SecretOdekake() {
  const r = useRec();
  const now = useNow();
  const coins = useCoins();
  const sceneRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  /** さいごに、キーボードで押したか（指・マウスなら、フォーカスを動かさない） */
  const byKey = useRef(false);
  /** 札の中身を 入れかえた時刻（すばやく 2 回押したとき、入れかわったボタンまで押さないように） */
  const swapped = useRef(-9999);
  /** この画面で おでかけ中を見ていたか（目の前で帰ってきたときは、知らせない） */
  const watched = useRef(0);
  const [lunch, setLunch] = useState<LunchId>("onigiri");
  const [item, setItem] = useState<ItemId>("none");
  const [walk, setWalk] = useState(false);
  const [near, setNear] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [album, setAlbum] = useState(false);
  const [msg, setMsg] = useState("");

  const trip = r.trip;
  const back = !!trip && isBack(trip, now);
  const away = !!trip && !back;
  const out = away && !walk;
  const [sky, month] = skyOf(now);
  const backKey = back ? trip.left : 0;
  const count = Object.keys(r.got).length;

  // 手元（next dev）で確かめるときだけ
  useEffect(() => {
    if (DEV) Object.assign(window, { __muchuOdekake: DEV });
  }, []);
  useEffect(() => {
    const x = bgRef.current?.getContext("2d");
    if (x) drawHome(x, sky, month, out);
  }, [sky, month, out]);
  // 章が画面の近くにあるか（タイマーの はやさ）
  useEffect(() => {
    const el = sceneRef.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver((es) => setNear(es[es.length - 1].isIntersecting), { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => setPace(away ? (near ? 1000 : 15_000) : 60_000), [away, near]);
  useEffect(() => () => setPace(60_000), []);
  // 歩いていく あいだ（CSS の hs-od-walk）
  useEffect(() => {
    if (!walk) return;
    const t = window.setTimeout(() => setWalk(false), WALK_MS);
    return () => window.clearTimeout(t);
  }, [walk]);
  useEffect(() => {
    if (away && trip) watched.current = trip.left;
  }, [away, trip]);
  // 帰ってきた知らせ（1 回のおでかけに 1 回。画面が見えていて、演出が出ていないとき）
  useEffect(() => {
    if (!backKey) return;
    let t = 0;
    const go = () => {
      if (told === backKey || document.hidden) return;
      if (document.querySelector(".hs-open")) return void (t = window.setTimeout(go, 1500));
      told = backKey;
      const box = sceneRef.current?.getBoundingClientRect();
      if (watched.current === backKey && box && box.bottom > 60 && box.top < window.innerHeight - 60) return;
      emit({ type: "toast", title: "しろが おでかけから 帰ってきたよ", sub: "『しろのおでかけ』で、絵はがきを うけとってね", color: "#5fbe85" });
    };
    const later = () => {
      window.clearTimeout(t);
      if (!document.hidden) t = window.setTimeout(go, 1800);
    };
    later();
    document.addEventListener("visibilitychange", later);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", later);
    };
  }, [backKey]);

  const focusSoon = () => {
    if (byKey.current) requestAnimationFrame(() => (cardRef.current?.querySelector<HTMLElement>("button, input:checked") ?? cardRef.current)?.focus({ preventScroll: true }));
  };
  /** 札の中身が かわる：すぐの 2 回めは押さない・見えている所まで（見えていれば、動かさない） */
  const swap = (get: () => HTMLElement | null) => {
    swapped.current = stamp();
    requestAnimationFrame(() => get()?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }));
    focusSoon();
  };

  /* ── 出かける・ひらく ── */

  const lackOf = (price: number) => Math.max(0, price - coins);
  const chosen = LUNCHES.find((x) => x.id === lunch && !lackOf(x.price)) ?? LUNCHES[0];
  const send = () => {
    primeAudio();
    const was = fresh();
    // ほかのタブで、もう出かけていた
    if (was.trip) return tick();
    if (chosen.price > 0 && !spendCoins(chosen.price)) {
      ring("pop", 0.3, [-3]);
      return setMsg(`コインが たりませんでした。いまは ${coinText(getSaved().coins)}です`);
    }
    const left = realNow();
    const ms = was.trips ? chosen.ms : FIRST_MS;
    const card = pickCard(was, chosen.zone, item);
    const sinceRare = chosen.zone < 2 ? was.sinceRare : card.zone === 3 ? 0 : was.sinceRare + 1;
    saveRec({ ...was, trip: { lunch: chosen.id, item, left, back: left + ms, card: card.id, seed: Math.floor(rnd() * 1e9) }, trips: was.trips + 1, sinceRare });
    track("odekake");
    setMsg(`しろが おでかけに 行きました。${leftText(ms)}で 帰ってきます`);
    ring("swish", 0.3, [0]);
    ring("box", 0.4, [0, 4, 7, 12, 7, 12], 0.16, 0.1);
    swap(() => sceneRef.current);
    setWalk(!still());
  };
  const open = () => {
    primeAudio();
    const was = fresh();
    const t = was.trip;
    const card = cardOf(t?.card);
    const from = lunchOf(t?.lunch);
    // ほかのタブで、もう うけとっていた
    if (!t || !card || !from || !isBack(t, realNow())) return tick();
    const had = was.got[card.id] as Got | undefined;
    const got: Got = { n: (had?.n ?? 0) + 1, day: todayKey(), item: t.item };
    const coin = from.coin + (had ? 0 : NEW_COIN);
    const all = { ...was.got, [card.id]: got };
    // 記録が先（とちゅうで閉じても、2 回は もらえない）
    saveRec({ ...was, trip: null, got: all });
    addCoins(coin);
    if (Object.keys(all).length >= GOAL) unlock("odekake");
    setOpened({ id: card.id, got, coin, first: !had });
    setMsg(`絵はがき「${card.name}」が とどきました。${card.say.replace("|", " ")} おみやげは ${coinText(coin)}です`);
    ring("swish", 0.35, [0]);
    ring(card.zone === 3 ? "bell" : "box", 0.4, card.zone === 3 ? [0, 4, 7, 12, 16, 19] : [7, 12, 16, 19], 0.11, 0.2);
    swap(() => cardRef.current);
  };
  const next = () => {
    primeAudio();
    setOpened(null);
    ring("pop", 0.3, [4]);
    swap(() => sceneRef.current);
  };

  /* ── 見た目 ── */

  const shown = opened && cardOf(opened.id);
  const first = r.trips === 0;
  const say = walk ? "いって|きまーす！" : back ? "ただいま！" : shown ? "たのし|かった！" : away ? "" : first ? "おべんとう| ちょうだい！" : HELLO[sky];
  const part = trip ? Math.min(1, Math.max(0, (now - trip.left) / Math.max(1, trip.back - trip.left))) : 0;
  const pct = Math.round(part * 100);
  const news = trip && away ? letters(trip).filter(([at]) => at <= part).slice(-2) : [];
  const choose = (set: () => void) => {
    primeAudio();
    ring("pop", 0.25, [5]);
    set();
  };

  return (
    <section className="hm-sec hs-od" aria-labelledby="hs-od-h">
      <div className="hm-wrap">
        <h2 id="hs-od-h" className="hm-h2 px-title">
          しろの<wbr />おでかけ
        </h2>
        <p className="hm-lead">
          <span className="keep">おべんとうを わたすと、</span>
          <span className="keep">しろが おでかけして、</span>
          <span className="keep">絵はがきを 持って 帰ってくるよ。</span>
        </p>

        <div className="hs-od-game" onClickCapture={(e) => void (byKey.current = e.detail === 0)}>
          <div className="hs-od-left">
            <div ref={sceneRef} className="hs-od-scene" role="img" aria-label={away ? "しろの家。しろは おでかけ中" : "しろの家の前に、しろが いる"}>
              <canvas ref={bgRef} className="hs-od-bg" width={HOME_W} height={HOME_H} />
              {out ? (
                <span className="hs-od-sign">おでかけ中</span>
              ) : (
                <span className={walk ? "hs-od-kid is-walk" : back ? "hs-od-kid is-hop" : "hs-od-kid"}>
                  <DressedShiro size={54} />
                  {walk && trip && trip.item !== "none" && <i style={{ backgroundImage: iconOf(itemOf(trip.item)?.icon ?? ENVELOPE) }} />}
                </span>
              )}
              {say && <span key={say} className="hs-od-say"><Keep text={say} /></span>}
            </div>
          </div>

          <div ref={cardRef} className={`hs-od-card is-${shown ? "got" : back ? "back" : away ? "away" : "home"}`} tabIndex={-1} onClickCapture={(e) => void (stamp() - swapped.current < 450 && e.stopPropagation())}>
            {shown && opened ? (
              <>
                <div key={opened.id + opened.got.n} className="hs-od-flip"><Pic card={shown} item={opened.got.item} /></div>
                <p className="hs-od-name"><Place card={shown} />{opened.first && <small>はじめて！</small>}</p>
                <p className="hs-od-words">{shown.say.split("|").map((s) => <span key={s}>{s}</span>)}</p>
                <p className="hs-od-gift"><Keep text={`おみやげ 夢中コイン +${opened.coin}${opened.first ? `|（はじめての絵はがき +${NEW_COIN} こみ）` : ""}`} /></p>
                <div className="hs-od-row">
                  <Save card={shown} got={opened.got} />
                  <button type="button" className="hm-btn hm-btn--main" onClick={next}><span><Keep text="つぎの| おでかけへ" /></span></button>
                </div>
              </>
            ) : back ? (
              <>
                <p className="hs-od-when"><Keep text="しろが| 帰ってきたよ！" /></p>
                <button type="button" className="hs-od-env" onClick={open}>
                  <i style={{ backgroundImage: iconOf(ENVELOPE) }} />
                  <span className="hm-btn hm-btn--main"><span><Keep text="絵はがきを| ひらく" /></span></span>
                </button>
              </>
            ) : away && trip ? (
              <>
                <p className="hs-od-when"><Keep text={trip.back - trip.left < 60_000 ? "もうすぐ| 帰ってくるよ" : `${clockText(trip)}| 帰ってくるよ`} /><small>{leftText(trip.back - now)}</small></p>
                <div className="hs-od-way" role="progressbar" aria-label="おでかけの 進みぐあい" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={leftText(trip.back - now)}>
                  <Sprite name="house" size={30} />
                  <svg viewBox="0 0 200 34" aria-hidden="true">
                    <path d={WAY} pathLength={100} className="hs-od-dots" />
                    <path d={WAY} pathLength={100} className="hs-od-done" strokeDasharray={`${pct} 200`} />
                    <circle cx={6 + part * 188} cy={wayY(part)} r={7} />
                  </svg>
                  <Sprite name="house" size={30} />
                </div>
                <ul className="hs-od-news" aria-label="しろからの たより">
                  {news.map(([, text]) => <li key={text}>{text}</li>)}
                </ul>
                <p className="hs-od-note"><Keep text="ページを とじても| だいじょうぶ。|また 見にきてね。" /></p>
              </>
            ) : (
              <>
                <p className="hs-od-chips">
                  <span>夢中コイン <b key={coins}>{coins}</b></span>
                  <span>{`絵はがき ${count}\u00a0/\u00a0${CARDS.length}`}</span>
                </p>
                <fieldset className="hs-od-set">
                  <legend>おべんとう</legend>
                  {LUNCHES.map((x) => (
                    <label key={x.id} className="hs-od-opt">
                      <input type="radio" name="hs-od-lunch" value={x.id} checked={chosen.id === x.id} disabled={lackOf(x.price) > 0} onChange={() => choose(() => setLunch(x.id))} />
                      <i style={{ backgroundImage: iconOf(x.icon) }} />
                      <b><Keep text={x.name} /></b>
                      <span><Keep text={x.far} /> <span className="keep">{x.time}</span></span>
                      <small>{lackOf(x.price) ? `あと ${coinText(lackOf(x.price))}` : x.price ? coinText(x.price) : "むりょう"}</small>
                    </label>
                  ))}
                </fieldset>
                <fieldset className="hs-od-set is-item">
                  <legend>もちもの</legend>
                  {ITEMS.map((x) => (
                    <label key={x.id} className="hs-od-opt">
                      <input type="radio" name="hs-od-item" value={x.id} checked={item === x.id} onChange={() => choose(() => setItem(x.id))} />
                      <i style={{ backgroundImage: iconOf(x.icon) }} />
                      <b>{x.name}</b>
                    </label>
                  ))}
                </fieldset>
                <p className="hs-od-note">{first ? <Keep text={`はじめての おでかけは、|${FIRST_MS / 1000}\u00a0秒くらいで 帰ってくるよ。`} /> : itemOf(item)?.note}</p>
                <button type="button" className="hm-btn hm-btn--main hs-od-go" onClick={send}><span><Keep text="いって|らっしゃい！" /></span></button>
              </>
            )}
          </div>

          <button type="button" className="hs-od-more" aria-expanded={album} aria-controls={album ? "hs-od-album" : undefined} onClick={() => setAlbum(!album)}>
            <Sprite name="postcard" size={34} />
            <span><Keep text="絵はがき| アルバム" /></span>
            <b>{`${count}\u00a0/\u00a0${CARDS.length}`}</b>
            <span aria-hidden="true">{album ? "▲" : "▼"}</span>
          </button>
          {album && <Album got={r.got} />}
        </div>

        <div className="hs-od-bar"><SoundSwitch /></div>
        <p className="sr-only" aria-live="polite">{back && !opened ? "しろが おでかけから 帰ってきました。絵はがきを ひらけます" : msg}</p>
      </div>
    </section>
  );
}
