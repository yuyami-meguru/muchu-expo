"use client";

/*
 * ひみつのホームの「その端末だけの記録」と、部品どうしの合図。
 * - 記録（音を出すか・見た演出・見つけたひみつ・落としたしずくの数…）は、ブラウザの localStorage にだけ残す
 *   （サーバーには送らない。読めない・書けないブラウザでも、遊べる。記録が残らないだけ）
 * - 合図：［もう一度見る］→ 舞台（secret-opening.tsx）、ひみつを見つけた → 知らせ（secret-toast.tsx）
 */
import { useSyncExternalStore } from "react";
import { touchGame } from "./games-memo";
import { EXTRA_PATTERNS, PUBLIC_PATTERNS, type PatternId } from "./opening/meta";
import { SECRETS, titleOf, UNLOCK_AT, type SecretId } from "./secret-found";
import { playNote, unlockAudio } from "./secret-sound";

const KEY = "muchu-secret";

export type Saved = {
  v: 1;
  /** 音を出す */
  sound: boolean;
  /** 開くたびに演出を見る（サーバーにはクッキー hs-every で伝える） */
  every: boolean;
  /** 演出のはやさ（0.6 ゆっくり・1 ふつう・1.6 はやい） */
  speed: number;
  /** 演出ごとの見た回数 */
  seen: Partial<Record<PatternId, number>>;
  /** 見つけたひみつ（見つけた時刻） */
  found: Partial<Record<SecretId, number>>;
  /** 白紙のキャンバスに落としたしずくの数 */
  drops: number;
  /** みくじで出た色（0〜7） */
  mikuji: number[];
  /** 押した小物 */
  toys: string[];
  /** 鳴らしたバンダナ（0〜7） */
  notes: number[];
  /** まねっこメロディの、いちばん長く続いた数（v0.33.0） */
  copyBest: number;
  /** このページに来た日（その端末の日づけ YYYY-MM-DD。新しい 60 日ぶん。v0.34.0 の毎日のスタンプ） */
  days: string[];
  /** きょうのおねがい（v0.37.0）：その日の進み（day がちがえば、きょうは 0 から） */
  mission: { day: string; prog: Partial<Record<MissionKind, number>>; done: boolean };
  /** 夢中コイン（v0.43.0）：遊び・ひみつ・おねがい・来た日で増える。しろのおきがえ（secret-closet.tsx）で使う */
  coins: number;
  /** きょう、遊んだ分のコインをいくつ入れたか（day がちがえば 0 から。1 日 COIN.playMax まで） */
  coinDay: string;
  coinPlay: number;
  /** コインをもう渡した印（ノートを白紙にもどしても残す＝同じことで 2 回もらえないように） */
  paid: string[];
  /** 来た日のコインを渡した日・おねがいのコインを渡した数（day がちがえば 0 から） */
  coinVisit: string;
  coinMission: { day: string; got: number };
};

/**
 * 夢中コインの増え方（v0.43.0。2026-12-02 ユーザー「13 周目も足す」）。どこでも、はじめの 1 回だけの遊びの分（play）は 1 日 playMax まで
 * - ひみつを見つける：secret ／ おねがいを 1 つかなえる：mission、3 つぜんぶ：さらに all ／ その日はじめて来る：visit ／ 遊びの 1 回：play
 */
export const COIN = { secret: 5, play: 1, playMax: 10, visit: 2, mission: 3, all: 10 } as const;

const EMPTY: Saved = { v: 1, sound: false, every: false, speed: 1, seen: {}, found: {}, drops: 0, mikuji: [], toys: [], notes: [], copyBest: 0, days: [], mission: { day: "", prog: {}, done: false }, coins: 0, coinDay: "", coinPlay: 0, paid: [], coinVisit: "", coinMission: { day: "", got: 0 } };

let state: Saved = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

/** コインの記録が無いとき（v0.42.0 までの人）：見つけたひみつの分 */
function foundIds(found: unknown): string[] {
  if (!found || typeof found !== "object") return [];
  const f = found as Record<string, unknown>;
  return SECRETS.filter((x) => f[x.id]).map((x) => x.id);
}
function legacyCoins(found: unknown): number {
  return foundIds(found).length * COIN.secret;
}

function load(): Saved {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Saved>;
    if (!v || typeof v !== "object") return EMPTY;
    return {
      ...EMPTY,
      sound: v.sound === true,
      every: v.every === true,
      speed: v.speed === 0.6 || v.speed === 1.6 ? v.speed : 1,
      seen: v.seen && typeof v.seen === "object" ? v.seen : {},
      found: v.found && typeof v.found === "object" ? v.found : {},
      drops: Number.isFinite(v.drops) ? Number(v.drops) : 0,
      mikuji: Array.isArray(v.mikuji) ? v.mikuji.filter((x) => Number.isInteger(x)) : [],
      toys: Array.isArray(v.toys) ? v.toys.filter((x) => typeof x === "string") : [],
      notes: Array.isArray(v.notes) ? v.notes.filter((x) => Number.isInteger(x)) : [],
      copyBest: Number.isInteger(v.copyBest) ? Number(v.copyBest) : 0,
      days: Array.isArray(v.days) ? v.days.filter((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(-60) : [],
      mission:
        v.mission && typeof v.mission === "object" && typeof v.mission.day === "string"
          ? { day: v.mission.day, prog: v.mission.prog && typeof v.mission.prog === "object" ? v.mission.prog : {}, done: v.mission.done === true }
          : { day: "", prog: {}, done: false },
      // v0.43.0 より前の記録には、コインが無い：それまでに見つけたひみつの分を、はじめに持たせる（1 こ COIN.secret。いまのノートにあるものだけ）
      coins: typeof v.coins === "number" && Number.isFinite(v.coins) ? Math.min(99_999, Math.max(0, Math.trunc(v.coins))) : legacyCoins(v.found),
      coinDay: typeof v.coinDay === "string" ? v.coinDay : "",
      coinPlay: typeof v.coinPlay === "number" && Number.isFinite(v.coinPlay) ? Math.max(0, Math.trunc(v.coinPlay)) : 0,
      // 前の版の記録（コインが無い）は、いま見つけているひみつの分を「もう渡した」ことにする（はじめの枚数と同じ）
      paid: Array.isArray(v.paid) ? v.paid.filter((x): x is string => typeof x === "string").slice(0, 400) : foundIds(v.found),
      coinVisit: typeof v.coinVisit === "string" ? v.coinVisit : Array.isArray(v.days) && v.days.includes(todayKey()) ? todayKey() : "",
      coinMission:
        v.coinMission && typeof v.coinMission === "object" && typeof v.coinMission.day === "string" && Number.isFinite(v.coinMission.got)
          ? { day: v.coinMission.day, got: Math.max(0, Math.trunc(Number(v.coinMission.got))) }
          : { day: "", got: 0 },
    };
  } catch {
    return EMPTY;
  }
}

function current(): Saved {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    state = load();
  }
  return state;
}

/** いまの記録（画面の部品の中では useSaved を使う） */
export const getSaved = current;

/** 記録を変える（fn は新しい記録を返す） */
export function update(fn: (s: Saved) => Saved) {
  state = fn(current());
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは使える */
  }
  for (const f of subs) f();
}

function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      state = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** 記録を読む（サーバーで描くときと、画面が動き出す前は、空の記録） */
export function useSaved(): Saved {
  return useSyncExternalStore(subscribe, current, () => EMPTY);
}

/** 夢中コインの数 */
export const useCoins = () => useSaved().coins;
/** コインを足す（コインの動き。0 以下はなにもしない） */
export function addCoins(n: number) {
  const k = Math.trunc(n);
  if (!Number.isFinite(k) || k <= 0) return;
  update((s) => ({ ...s, coins: Math.min(99_999, s.coins + k) }));
}
/** コインを使う（足りなければ false） */
export function spendCoins(n: number): boolean {
  const k = Math.trunc(n);
  if (!Number.isFinite(k) || k <= 0) return false;
  if (current().coins < k) return false;
  update((s) => ({ ...s, coins: s.coins - k }));
  return true;
}
/** 遊びの 1 回ぶん（1 日 COIN.playMax まで。きょうのおねがいに入っていない遊びでも） */
function coinForPlay() {
  const day = todayKey();
  const s = current();
  const got = s.coinDay === day ? s.coinPlay : 0;
  if (got >= COIN.playMax) return;
  update((x) => ({ ...x, coins: Math.min(99_999, x.coins + COIN.play), coinDay: day, coinPlay: (x.coinDay === day ? x.coinPlay : 0) + COIN.play }));
}

/* ───── 合図 ───── */

/** one：1 つ見る・seq：つづけて見る・jam：いっしょに奏でる（押すと光と音。押しても終わらない） */
export type PlayMode = "one" | "seq" | "jam";
export type StageEvent =
  | { type: "play"; ids: PatternId[]; mode: PlayMode; msg?: number }
  | { type: "toast"; title: string; sub?: string; color?: string }
  | { type: "found"; id: SecretId }
  /** きょうのおねがいを、ぜんぶかなえた（夢中カプセルが +1 回） */
  | { type: "mission" };

const listeners = new Set<(e: StageEvent) => void>();
export function on(f: (e: StageEvent) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export function emit(e: StageEvent) {
  for (const f of listeners) f(e);
}

/** 音を出す設定にしているなら、押したこのときに音の用意をする（押した中で呼ぶこと） */
export function primeAudio() {
  if (current().sound) unlockAudio();
}

/** 演出を流す（押したボタンから呼ぶ） */
export function requestPlay(ids: PatternId[], mode: PlayMode = "one", msg?: number) {
  primeAudio();
  emit({ type: "play", ids, mode, msg });
}

/**
 * 手元（next dev）で確かめるときだけ：?hsDay=YYYY-MM-DD で「きょう」をかえる（きょうのおねがい・12 月のまど・夢中カプセル・来た日）。
 * 本番では読まない（v0.38.0）
 */
function devDay() {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("hsDay");
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

/** その端末の今日の日づけ（YYYY-MM-DD） */
export function todayKey(d?: Date) {
  if (!d) {
    const dd = devDay();
    if (dd) return dd;
  }
  const t = d ?? new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

/** 来た日を記録する（1 日 1 回。ちがう日に 3 回来たら、ひみつ「また来たよ」）。v0.34.0 */
export function recordVisit() {
  const day = todayKey();
  const s = current();
  if (!s.days.includes(day)) update((x) => ({ ...x, days: [...x.days, day].slice(-60) }));
  // 来た日のコイン（その日はじめて。ノートを白紙にもどしても、同じ日は 2 回もらえない）
  if (current().coinVisit !== day) update((x) => ({ ...x, coins: Math.min(99_999, x.coins + COIN.visit), coinVisit: day }));
  if (current().days.length >= 3) unlock("days3");
}

/** 音を出す・出さないを切りかえる（押した中で呼ぶ） */
export function setSound(on: boolean) {
  if (on && unlockAudio()) playNote({ n: 12, kind: "bell", v: 0.4 });
  update((s) => ({ ...s, sound: on }));
  if (on) emit({ type: "toast", title: "音を出します", sub: "スマホが消音（マナーモード）のときは、鳴らないことがあります" });
}

/** ［開くたびに演出を見る］を切りかえる（サーバーは、クッキー hs-every を見て演出を出す） */
export function setEvery(on: boolean, cookieName: string) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = on ? `${cookieName}=1; path=/; max-age=31536000; SameSite=Lax${secure}` : `${cookieName}=; path=/; max-age=0; SameSite=Lax${secure}`;
  update((s) => ({ ...s, every: on }));
}

/** ［開くたびに］にしている人のクッキーを書き直す（Safari は、ページが書いたクッキーを 7 日で消すため。開くたびに呼ぶ） */
export function syncEveryCookie(cookieName: string) {
  if (!current().every) return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${cookieName}=1; path=/; max-age=31536000; SameSite=Lax${secure}`;
}

/** ひみつを見つけた（はじめてのときだけ知らせる） */
export function unlock(id: SecretId) {
  const s = current();
  if (s.found[id]) return;
  const found = { ...s.found, [id]: Date.now() };
  // ノートを白紙にもどしたあとで、もう一度見つけても、コインは 1 回だけ
  const pay = !s.paid.includes(id);
  update((x) => ({ ...x, found, ...(pay ? { coins: Math.min(99_999, x.coins + COIN.secret), paid: [...x.paid, id] } : {}) }));
  const def = SECRETS.find((x) => x.id === id);
  // 数えるのは、いまのノートにあるひみつだけ（前の版の知らない印は数えない。foundCount と同じ）
  const n = SECRETS.filter((x) => found[x.id]).length;
  emit({ type: "found", id });
  emit({ type: "toast", title: `ひみつを見つけた！「${def?.name ?? id}」`, sub: `${n >= UNLOCK_AT && n - 1 < UNLOCK_AT ? "9 つ目の演出が開きました（白紙の演出の、いちばん下）" : `${n} / ${SECRETS.length}`}${pay ? `　コイン +${COIN.secret}` : ""}` });
  // 称号が上がったとき（v0.36.0）
  const before = titleOf(n - 1, SECRETS.length).name;
  const after = titleOf(n, SECRETS.length).name;
  if (after !== before) emit({ type: "toast", title: `称号が「${after}」になりました！`, sub: "ひみつのノートで見られます" });
  // 全部見つけたとき
  if (SECRETS.every((x) => found[x.id])) emit({ type: "toast", title: "ひみつのノート、コンプリート！", sub: `${SECRETS.length} こ、ぜんぶ見つけました。ありがとう！` });
}

/** いくつ見つけたか */
export const foundCount = (s: Saved) => SECRETS.filter((x) => s.found[x.id]).length;
export const ninthOpen = (s: Saved) => foundCount(s) >= UNLOCK_AT;

/* ───── きょうのおねがい（v0.37.0。2026-11-30 ユーザー「7 周目も足す」） ─────
 * 毎日（その端末の日づけで）ちがう 3 つの小さなおねがい。それぞれの遊びが track() で数える。
 * 3 つともかなえると、ひみつ「きょうのおねがい」と、夢中カプセルがその日だけ +1 回（secret-capsule.tsx の limit）
 */
export type MissionKind = "mikuji" | "capsule" | "notes" | "drops" | "plays" | "rhythm" | "match" | "box" | "copy" | "jam" | "sky" | "toys" | "jump" | "radio" | "advent" | "hide" | "sumo" | "story" | "fuku" | "quiz" | "machigai" | "daruma" | "kirie" | "sugoroku" | "closet" | "micro" | "hoi" | "reversi" | "room" | "garden" | "odekake" | "golf" | "kasane" | "logic" | "tsuri" | "tower" | "anime" | "nazo" | "oto" | "pinball" | "meiro" | "shiritori" | "crepe" | "kendama" | "hikouki" | "koma" | "senro" | "karuta" | "tako" | "hane" | "ohajiki" | "osechi" | "tangram" | "nenga" | "manekko" | "mochi" | "otoshi" | "hitofude" | "dokoka" | "yukidaruma" | "kakizome" | "origami" | "present" | "korokoro" | "gassho" | "hockey" | "osouji" | "skate" | "koppu" | "taketombo" | "hanko" | "dango" | "unten" | "mogura" | "mangekyo" | "kagee" | "neko" | "tejina" | "joya" | "hatsumode";
/**
 * v0.38.0 で足したおねがいは、この日から出す（公開した日のおねがいが、とちゅうで変わらないように。
 * 前の日までは、前と同じ 12 種類から同じ 3 つが選ばれる）
 */
const V38_FROM = "2026-12-02";
/** v0.39.0 で足したおねがい（しろをさがせ）も、同じく公開した次の日から */
const V39_FROM = "2026-12-02";
/** v0.40.0 で足したおねがい（紙ずもう・しろのぼうけん・白紙ふくわらい）も、公開した次の日から */
const V40_FROM = "2026-12-02";
/** v0.41.0 で足したおねがい（夢中万博クイズ・まちがいさがし）も、公開した次の日から */
const V41_FROM = "2026-12-02";
/** v0.42.0 で足したおねがい（だるまさんがころんだ・白紙きりえ・夢中万博すごろく）は、公開した次の日（12/3）から */
const V42_FROM = "2026-12-03";
/** v0.43.0 で足したおねがい（しろのおきがえ・5 びょうチャレンジ・あっちむいてホイ）も、公開した次の日から（12/3 に公開） */
const V43_FROM = "2026-12-04";
/** v0.44.0 で足したおねがい（白紙リバーシ・しろのおへや・しろの花だん）も、公開した次の日から */
const V44_FROM = "2026-12-04";
/** v0.45.0 で足したおねがい（しろのおでかけ・紙だまゴルフ・いろかさね・白紙ロジック）は、12/5 から（12/4 のおねがいは、もう決まっている） */
const V45_FROM = "2026-12-05";
/** v0.46.0 で足したおねがい（しろのつりぼり・紙つみタワー・パラパラ工房・しろのなぞとき）は、12/7 から（日をまたいで出しても、出した日のおねがいが変わらないように） */
const V46_FROM = "2026-12-07";
/** v0.47.0 で足したおねがい（ドレミ あてっこ・白紙ピンボール・白紙めいろ・しろと しりとり）は、12/8 から */
const V47_FROM = "2026-12-08";
/** v0.48.0 で足したおねがい（クレープやさん・紙けんだま・紙ひこうき・白紙ごま・白紙せんろ・しろと かるた）は、12/10 から */
const V48_FROM = "2026-12-10";
/** v0.49.0 で足したおねがい（白紙だこ・はねつき・おはじき・おせちの じゅうばこ・タングラム・ねんがじょう）は、12/11 から */
const V49_FROM = "2026-12-11";
/** v0.50.0 で足したおねがい（まねっこ ドレミ・もちつき・だるまおとし・ひとふで・どこかな？・ゆきだるま）は、12/13 から */
const V50_FROM = "2026-12-13";
/** v0.51.0 で足したおねがい（かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケー）は、12/17 から */
const V51_FROM = "2026-12-17";
/** v0.52.0 で足したおねがい（おおそうじ・スケート・コップけんばん・たけとんぼ・はんこ・だんごや）は、12/20 から */
const V52_FROM = "2026-12-20";
/** v0.53.0 で足したおねがい（でんしゃ・もぐら・まんげきょう・かげえ・ねこが ねてるよ・てじな）は、12/23 から */
const V53_FROM = "2026-12-23";
/** v0.54.0：お正月（じょやの かね・しろと はつもうで）。くじには 大みそかから 入る */
const V54_FROM = "2026-12-31";
/**
 * v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）：年末と お正月は、その日の あそびを 1 つめの おねがいに
 * （お正月の 札の「きょうの あそび」と 同じ＝oshogatsu-panel.tsx）。のこりの 2 つは いつもどおり。12/28 から（出した 日の おねがいは 変えない）
 */
export const NY_FIRST: Readonly<Record<string, MissionKind>> = {
  "12-28": "mochi", "12-29": "nenga", "12-30": "osechi", "12-31": "joya",
  "01-01": "hatsumode", "01-02": "kakizome", "01-03": "hane", "01-04": "karuta", "01-05": "tako", "01-06": "fuku", "01-07": "koma",
};
const NY_FIRST_FROM = "2026-12-28";
/** 12 月 1 日から 25 日（12 月のまどが開ける日） */
export const inAdvent = (day: string) => day.slice(5, 7) === "12" && Number(day.slice(8, 10)) <= 25;
export const MISSION_DEFS: { kind: MissionKind; need: number; text: string; href: string; from?: string; only?: (day: string) => boolean }[] = [
  { kind: "mikuji", need: 1, text: "夢中いろみくじを引く", href: "#hs-mk-h" },
  { kind: "capsule", need: 1, text: "夢中カプセルを引く", href: "#hs-cp-h" },
  { kind: "notes", need: 8, text: "白いバンダナを 8\u00a0回鳴らす", href: "#hs-band-h" },
  { kind: "drops", need: 10, text: "キャンバスに 10\u00a0しずく落とす", href: "#hs-paint-h" },
  { kind: "plays", need: 2, text: "白紙の演出を 2\u00a0つ見る", href: "#hs-th-h" },
  { kind: "rhythm", need: 1, text: "夢中リズムを 1\u00a0曲さいごまで", href: "#hs-rh-h" },
  { kind: "match", need: 1, text: "ドット絵あわせを 1\u00a0回クリア", href: "#hs-mt-h" },
  { kind: "box", need: 1, text: "オルゴールで曲を鳴らす", href: "#hs-mb-h" },
  { kind: "copy", need: 3, text: "まねっこメロディで 3\u00a0回せいかい", href: "#hs-band-h" },
  { kind: "jam", need: 10, text: "いっしょに奏でるで 10\u00a0回押す", href: "#hs-th-h" },
  { kind: "sky", need: 1, text: "いちばん上の空の飾りを押す", href: "#hs-title" },
  { kind: "toys", need: 3, text: "いちばん上の小物を 3\u00a0回押す", href: "#hs-title" },
  // v0.38.0（2026-12-01 ユーザー「8 周目も足す」）
  { kind: "jump", need: 1, text: "夢中ジャンプで 30\u00a0点", href: "#hs-jp-h", from: V38_FROM },
  { kind: "radio", need: 5, text: "ひみつの放送局で 5\u00a0回流す", href: "#hs-bc-h", from: V38_FROM },
  { kind: "advent", need: 1, text: "12 月のまどを開ける", href: "#hs-ad-h", from: V38_FROM, only: inAdvent },
  // v0.39.0（2026-12-01 ユーザー「9 周目も足す」）
  { kind: "hide", need: 1, text: "かくれている「しろ」を見つける", href: "#hs-hide", from: V39_FROM },
  // v0.40.0（2026-12-01 ユーザー「10 周目も足す」）
  { kind: "sumo", need: 1, text: "紙ずもうで 1\u00a0回勝つ", href: "#hs-sm-h", from: V40_FROM },
  { kind: "story", need: 1, text: "しろのぼうけんで、おわりを 1\u00a0つ見る", href: "#hs-st-h", from: V40_FROM },
  { kind: "fuku", need: 1, text: "白紙ふくわらいを 1\u00a0回あそぶ", href: "#hs-fk-h", from: V40_FROM },
  // v0.41.0（2026-12-01 ユーザー「11 周目も足す」）
  { kind: "quiz", need: 3, text: "夢中万博クイズで 3\u00a0問正解", href: "#hs-qz-h", from: V41_FROM },
  { kind: "machigai", need: 1, text: "まちがいさがしを 1\u00a0つクリア", href: "#hs-mc-h", from: V41_FROM },
  // v0.42.0（2026-12-02 ユーザー「12 周目も足す」）
  { kind: "daruma", need: 1, text: "だるまさんがころんだで、しろにタッチ", href: "#hs-dr-h", from: V42_FROM },
  { kind: "kirie", need: 1, text: "白紙きりえを 1\u00a0まいひらく", href: "#hs-kr-h", from: V42_FROM },
  { kind: "sugoroku", need: 1, text: "夢中万博すごろくで、ゴールまで", href: "#hs-sg-h", from: V42_FROM },
  // v0.43.0（2026-12-02 ユーザー「13 周目も足す」）
  { kind: "closet", need: 1, text: "しろを 1\u00a0つ きせかえる", href: "#hs-kc-h", from: V43_FROM },
  { kind: "micro", need: 1, text: "5 びょうチャレンジで 10\u00a0点", href: "#hs-mg-h", from: V43_FROM },
  { kind: "hoi", need: 1, text: "あっちむいてホイで 1\u00a0回 勝つ", href: "#hs-ah-h", from: V43_FROM },
  // v0.44.0（2026-12-03 ユーザー「14 周目も足す」）
  { kind: "reversi", need: 1, text: "白紙リバーシを さいごまで", href: "#hs-rv-h", from: V44_FROM },
  { kind: "room", need: 1, text: "おへやに 1\u00a0つ かざる", href: "#hs-ro-h", from: V44_FROM },
  { kind: "garden", need: 1, text: "花だんに 水を やる", href: "#hs-gd-h", from: V44_FROM },
  // v0.45.0（2026-12-03 ユーザー「15 周目も足す」）
  { kind: "odekake", need: 1, text: "しろを おでかけに おくりだす", href: "#hs-od-h", from: V45_FROM },
  { kind: "golf", need: 3, text: "紙だまゴルフで 3\u00a0ホール まわる", href: "#hs-pg-h", from: V45_FROM },
  { kind: "kasane", need: 1, text: "いろかさねで、緑の紙を つくる", href: "#hs-ks-h", from: V45_FROM },
  { kind: "logic", need: 1, text: "白紙ロジックを 1\u00a0まい とく", href: "#hs-lg-h", from: V45_FROM },
  // v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
  { kind: "tsuri", need: 1, text: "つりぼりで、さかなを 1\u00a0ぴき つる", href: "#hs-fs-h", from: V46_FROM },
  { kind: "tower", need: 1, text: "紙つみタワーで 10\u00a0だん つむ", href: "#hs-tw-h", from: V46_FROM },
  { kind: "anime", need: 1, text: "パラパラ工房で、アニメを 1\u00a0つ 見る", href: "#hs-pp-h", from: V46_FROM },
  { kind: "nazo", need: 1, text: "しろのなぞときを 1\u00a0つ とく", href: "#hs-nz-h", from: V46_FROM },
  // v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
  { kind: "oto", need: 1, text: "ドレミ あてっこを 1\u00a0回 あそぶ", href: "#hs-oa-h", from: V47_FROM },
  { kind: "pinball", need: 1, text: "白紙ピンボールを 1\u00a0回 あそぶ", href: "#hs-pb-h", from: V47_FROM },
  { kind: "meiro", need: 1, text: "白紙めいろを 1\u00a0つ ゴールまで", href: "#hs-mz-h", from: V47_FROM },
  { kind: "shiritori", need: 1, text: "しろと しりとりを 5\u00a0回 つづける", href: "#hs-sr-h", from: V47_FROM },
  // v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
  { kind: "crepe", need: 1, text: "しろの クレープやさんで 3\u00a0こ わたす", href: "#hs-cr-h", from: V48_FROM },
  { kind: "kendama", need: 1, text: "紙けんだまで わざを 1\u00a0つ きめる", href: "#hs-kd-h", from: V48_FROM },
  { kind: "hikouki", need: 1, text: "紙ひこうきを 1\u00a0回 とばす", href: "#hs-hk-h", from: V48_FROM },
  { kind: "koma", need: 1, text: "白紙ごまに 色を ぬって まわす", href: "#hs-gm-h", from: V48_FROM },
  { kind: "senro", need: 1, text: "白紙せんろを 1\u00a0つ クリア", href: "#hs-sn-h", from: V48_FROM },
  { kind: "karuta", need: 1, text: "しろと かるたを 1\u00a0回 あそぶ", href: "#hs-kt-h", from: V48_FROM },
  // v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
  { kind: "tako", need: 1, text: "白紙だこを 1\u00a0回 あげる", href: "#hs-tk-h", from: V49_FROM },
  { kind: "hane", need: 1, text: "しろと はねつきを 5\u00a0回 つづける", href: "#hs-hn-h", from: V49_FROM },
  { kind: "ohajiki", need: 1, text: "しろと おはじきを 1\u00a0回 あそぶ", href: "#hs-oh-h", from: V49_FROM },
  { kind: "osechi", need: 1, text: "おせちの じゅうばこを 1\u00a0つ つめる", href: "#hs-os-h", from: V49_FROM },
  { kind: "tangram", need: 1, text: "白紙タングラムで 1\u00a0つ つくる", href: "#hs-tn-h", from: V49_FROM },
  { kind: "nenga", need: 1, text: "しろの ねんがじょうを 1\u00a0まい つくる", href: "#hs-ng-h", from: V49_FROM },
  // v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
  { kind: "manekko", need: 1, text: "まねっこ ドレミで 5\u00a0つ まねする", href: "#hs-mn-h", from: V50_FROM },
  { kind: "mochi", need: 1, text: "しろと もちつきで おもちを 1\u00a0つ つく", href: "#hs-mo-h", from: V50_FROM },
  { kind: "otoshi", need: 1, text: "白紙だるまおとしで 1\u00a0だん とばす", href: "#hs-do-h", from: V50_FROM },
  { kind: "hitofude", need: 1, text: "白紙ひとふでを 1\u00a0つ とく", href: "#hs-hf-h", from: V50_FROM },
  { kind: "dokoka", need: 1, text: "どこかな？で さがしものを 3\u00a0つ 見つける", href: "#hs-dk-h", from: V50_FROM },
  { kind: "yukidaruma", need: 1, text: "しろの ゆきだるまを 1\u00a0つ つくる", href: "#hs-yd-h", from: V50_FROM },
  // v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
  { kind: "kakizome", need: 1, text: "白紙かきぞめで 1\u00a0まい 書く", href: "#hs-kg-h", from: V51_FROM },
  { kind: "origami", need: 1, text: "白紙おりがみで 1\u00a0つ おる", href: "#hs-og-h", from: V51_FROM },
  { kind: "present", need: 1, text: "しろの プレゼントくばりで 5\u00a0こ とどける", href: "#hs-pr-h", from: V51_FROM },
  { kind: "korokoro", need: 1, text: "白紙ころころの コースを 1\u00a0つ クリアする", href: "#hs-ko-h", from: V51_FROM },
  { kind: "gassho", need: 1, text: "しろの がっしょうだんで 1\u00a0きょく うたう", href: "#hs-gs-h", from: V51_FROM },
  { kind: "hockey", need: 1, text: "しろと ホッケーで 1\u00a0点 とる", href: "#hs-hy-h", from: V51_FROM },
  // v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
  { kind: "osouji", need: 1, text: "しろの おおそうじで 1\u00a0へや かたづける", href: "#hs-ok-h", from: V52_FROM },
  { kind: "skate", need: 1, text: "しろの スケートで ほしを 5\u00a0こ あつめる", href: "#hs-sk-h", from: V52_FROM },
  { kind: "koppu", need: 1, text: "コップけんばんで 1\u00a0きょく えんそうする", href: "#hs-kb-h", from: V52_FROM },
  { kind: "taketombo", need: 1, text: "白紙たけとんぼを 1\u00a0回 キャッチする", href: "#hs-tb-h", from: V52_FROM },
  { kind: "hanko", need: 1, text: "白紙はんこを 1\u00a0回 おす", href: "#hs-hc-h", from: V52_FROM },
  { kind: "dango", need: 1, text: "しろの だんごやで 1\u00a0もん そろえる", href: "#hs-dg-h", from: V52_FROM },
  // v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
  { kind: "unten", need: 1, text: "しろの でんしゃで 1\u00a0回 ぴったり とまる", href: "#hs-un-h", from: V53_FROM },
  { kind: "mogura", need: 1, text: "もぐもぐ もぐらで 1\u00a0回に 10\u00a0こ あげる", href: "#hs-mr-h", from: V53_FROM },
  { kind: "mangekyo", need: 1, text: "白紙まんげきょうの もようを 1\u00a0まい とる", href: "#hs-my-h", from: V53_FROM },
  { kind: "kagee", need: 1, text: "しろの かげえを 1\u00a0つ つくる", href: "#hs-ke-h", from: V53_FROM },
  { kind: "neko", need: 1, text: "「ねこが ねてるよ」を 1\u00a0めん クリアする", href: "#hs-nk-h", from: V53_FROM },
  { kind: "tejina", need: 1, text: "しろの てじなを 1\u00a0つ 見る", href: "#hs-tj-h", from: V53_FROM },
  { kind: "joya", need: 1, text: "じょやの かねを 1\u00a0回 つく", href: "#hs-jk-h", from: V54_FROM },
  { kind: "hatsumode", need: 1, text: "しろと はつもうでに 行く", href: "#hs-hm-h", from: V54_FROM },
];
/** 重いゲーム（1 日のおねがいに 1 つまで） */
// v0.41.0：まちがいさがしも（ドット絵あわせと同じくらいかかる）
// v0.42.0：夢中万博すごろくも（ゴールまで数分かかる）
// v0.44.0：白紙リバーシも（5 分くらいかかる）
const HEAVY: MissionKind[] = ["rhythm", "match", "jump", "machigai", "sugoroku", "reversi"];
/** その日のおねがい 3 つ（日づけから決まる。重いゲーム＝夢中リズム・ドット絵あわせ・夢中ジャンプ は、1 日に 1 つまで） */
/**
 * v0.42.0：12/3 からは、日づけに印をつけて選び直す（足したおねがいが、12 月のうちに出るように。印がないと、だるまさんは 1/4 まで出なかった）。
 * v0.43.0：V43_FROM からは、さらに別の印で選び直す（足した 3 つ＝しろのおきがえ・5 びょう・あっちむいてホイが、はやめに出るように）。
 * 印は、その日からの 12 月に どのおねがいも 1 回は出て、新しいおねがいは 1 週間のうちに出て 2 回以上、
 * かたよりがいちばん小さいものを選んだ（.work/v042/salt42.mjs・salt43.mjs）。前の日までは、前の版と同じ 3 つ
 */
const PICK_SALTS: { from: string; salt: string }[] = [
  { from: V42_FROM, salt: "#90" },
  // v0.44.0：v0.43.0 と同じ 12/4 から。3 つの新しい章（リバーシ・へや・花だん）も入れて選び直し
  { from: V44_FROM, salt: "#3611" },
  // v0.45.0：12/5 から。4 つの新しい章（おでかけ・ゴルフ・いろかさね・ロジック）も入れて選び直し（.work/v045/salt45.mjs）
  { from: V45_FROM, salt: "#141485" },
  // v0.46.0：12/7 から。4 つの新しい章（つりぼり・タワー・パラパラ・なぞとき）も入れて選び直し（.work/v045/salt46.mjs）
  { from: V46_FROM, salt: "#268154" },
  // v0.47.0：12/8 から。4 つの新しい章（あてっこ・ピンボール・めいろ・しりとり）も入れて選び直し（.work/v045/salt47.mjs）
  { from: V47_FROM, salt: "#270049" },
  // v0.48.0：12/10 から。6 つの新しい章（クレープ・けんだま・紙ひこうき・白紙ごま・せんろ・かるた）も入れて選び直し（.work/v045/salt48.mjs）
  { from: V48_FROM, salt: "#159971" },
  // v0.49.0：12/11 から。6 つの新しい章（たこ・はねつき・おはじき・おせち・タングラム・ねんがじょう）も入れて選び直し（.work/v045/salt49.mjs）
  { from: V49_FROM, salt: "#253064" },
  // v0.50.0：12/13 から。6 つの新しい章（まねっこ・もちつき・だるまおとし・ひとふで・どこかな・ゆきだるま）も入れて選び直し（.work/v045/salt50b.mjs）
  { from: V50_FROM, salt: "#964002" },
  // v0.51.0：12/17 から。6 つの新しい章（かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケー）も入れて選び直し（.work/v045/salt51.mjs）
  { from: V51_FROM, salt: "#538378" },
  // v0.52.0：12/20 から。6 つの新しい章（おおそうじ・スケート・コップけんばん・たけとんぼ・はんこ・だんごや）も入れて選び直し（.work/v045/salt52.mjs）
  { from: V52_FROM, salt: "#915021" },
  // v0.53.0：12/23 から。6 つの新しい章（でんしゃ・もぐら・まんげきょう・かげえ・ねこが ねてるよ・てじな）も入れて選び直し（.work/v045/salt53.mjs）
  { from: V53_FROM, salt: "#1516013" },
  // v0.54.0：大みそかから。2 つの新しい章（じょやの かね・しろと はつもうで）も入れて選び直し（1/24 まで、同じ おねがいが 5 日以内に また 来ない。.work/v0540/salt54.mjs）
  { from: V54_FROM, salt: "#6245842" },
];
/** その日に使う印（あとのものほど優先。無ければ空） */
const pickSaltOf = (day: string) => PICK_SALTS.filter((x) => day >= x.from).pop()?.salt ?? "";
export function missionsOf(day: string) {
  const key = day + pickSaltOf(day);
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const r = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const left = MISSION_DEFS.filter((d) => (!d.from || day >= d.from) && (!d.only || d.only(day)));
  const out: typeof MISSION_DEFS = [];
  const first = day >= NY_FIRST_FROM ? left.findIndex((d) => d.kind === NY_FIRST[day.slice(5)]) : -1;
  if (first >= 0) out.push(...left.splice(first, 1));
  while (out.length < 3 && left.length) {
    const m = left.splice(Math.floor(r() * left.length), 1)[0];
    if (HEAVY.includes(m.kind) && out.some((x) => HEAVY.includes(x.kind))) continue;
    out.push(m);
  }
  return out;
}
/** きょうのおねがいを、ぜんぶかなえたか（夢中カプセルの +1 回に使う） */
export const missionBonus = () => {
  const m = current().mission;
  return m.day === todayKey() && m.done;
};
/** 遊びが「1 つした」を知らせる（きょうのおねがいに入っていなければ、なにもしない） */
export function track(kind: MissionKind, n = 1) {
  if (typeof window === "undefined" || n <= 0) return;
  coinForPlay();
  // v0.53.0：ゲームの ページの「さいきん」（games-memo.ts）。おねがいの 日で なくても 覚える（演出を 見た だけ・空や 小物は 数えない）
  const played = kind === "plays" ? undefined : MISSION_DEFS.find((d) => d.kind === kind);
  if (played?.href.endsWith("-h")) touchGame(played.href);
  const day = todayKey();
  const defs = missionsOf(day);
  const def = defs.find((d) => d.kind === kind);
  if (!def) return;
  const was = current().mission;
  const m = was.day === day ? was : { day, prog: {}, done: false };
  const have = m.prog[kind] ?? 0;
  // かなえたおねがいは、もう数えない（いっしょに奏でるなどで、押すたびに記録を書かないように）
  if (m.done || have >= def.need) return;
  const prog = { ...m.prog, [kind]: Math.min(def.need, have + n) };
  const done = defs.every((d) => (prog[d.kind] ?? 0) >= d.need);
  // おねがいのコイン：かなえた数 × mission、ぜんぶなら さらに all。その日にもう渡した分は引く（ノートを白紙にもどしても 2 回もらえない）
  const target = defs.filter((d) => (prog[d.kind] ?? 0) >= d.need).length * COIN.mission + (done ? COIN.all : 0);
  const prev = current().coinMission;
  const given = prev.day === day ? prev.got : 0;
  const pay = Math.max(0, target - given);
  update((s) => ({ ...s, mission: { day, prog, done }, coins: Math.min(99_999, s.coins + pay), coinMission: { day, got: Math.max(given, target) } }));
  if (!done) {
    // 1 つかなえたとき（おねがいの札は、ページの上のほう。遊んでいる所で知らせる）
    if ((prog[kind] ?? 0) >= def.need) {
      const k = defs.filter((d) => (prog[d.kind] ?? 0) >= d.need).length;
      emit({ type: "toast", title: `きょうのおねがい、1 つかなえました（${k} / ${defs.length}）`, sub: `${def.text}${pay ? `　コイン +${pay}` : ""}`, color: "#f7d03a" });
    }
    return;
  }
  emit({ type: "mission" });
  emit({ type: "toast", title: "きょうのおねがい、ぜんぶかなえました！", sub: `夢中カプセルが、きょうはもう 1 回引けます${pay ? `　コイン +${pay}` : ""}`, color: "#f7d03a" });
  unlock("mission");
}

/** 演出を見た（始まったとき） */
export function markSeen(id: PatternId) {
  track("plays");
  update((s) => ({ ...s, seen: { ...s.seen, [id]: (s.seen[id] ?? 0) + 1 } }));
  unlock("first");
  const s = current();
  if (PUBLIC_PATTERNS.every((p) => (s.seen[p.id] ?? 0) > 0)) unlock("all8");
  // v0.39.0：おまけの演出（ゆき・はなび）を 2 つとも見た
  if (EXTRA_PATTERNS.every((p) => (s.seen[p.id] ?? 0) > 0)) unlock("extra");
}
