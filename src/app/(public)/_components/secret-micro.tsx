"use client";

/*
 * 5 びょうチャレンジ（ひみつのホーム）。v0.43.0（2026-12-02 ユーザー「13 周目も足す」）
 * 1 つ 5 秒くらいの 小さなゲーム（18 こ）が、つぎつぎに出てくる遊び。
 * - 流れ：大きな 1 行の指示（1 秒ほど。操作も、その下に）→ 遊ぶ（へっていく時間の帯）→ すぐ ○ か ×（まちがえたら、正しい答えに輪）→ 次のゲーム
 * - ハートは 3 こ。ミスで 1 こへって、0 こで おしまい。1 つクリアで 1 点、5 れんぞくごとに、おまけの 1 点
 * - 4 こ遊ぶごとに はやくなる（時間が 95%・90%…65% まで。28 こから先は、それより はやくはならない）。「ゆっくり」は、時間が 1.6 倍で、はやくならない
 * - ゲームの中の時計（t）は、はやさの分だけ速く・おそく進む（答える時間も、動くものの速さも、いっしょに変わる）
 * - 操作：押す・連打・おしたまま はなす・間を合わせる・よける・スワイプ・バランス・じゅんばん・見くらべる・おぼえる・数える。
 *   どれも、指・マウス・キーボード（数字・矢印・スペース）で遊べる。色で答えるゲームは、色ごとに形（●▲★…）もつける
 * - 出る順は、18 こを混ぜて 1 回ずつ（ひとまわりしたら、混ぜなおす。同じゲームは続かない）。はじめの 2 つは、かんたんなもの
 * - 止まる：ほかのタブ・アプリへ移ったとき・遊ぶ所が見えなくなったとき・白紙の演出が始まったとき。つづきは、止めたゲームを新しい問題で はじめから
 *   （止めているあいだに、おぼえたり考えたりできないように）。［やめる］・Esc は、そこまでの点で おしまい（0 点なら、はじめの画面）
 * - 結果の画面が出て 0.9 秒あと（知らせが、遊ぶ所にかぶらないように）：10 点で、きょうのおねがい track("micro")。30 点で、ひみつ「5 秒の名人」unlock("micro")
 * - 記録は、その端末の localStorage の muchu-micro（{ v: 1, best: いちばんの点, plays: 遊んだ回数 }）だけ。残せないブラウザでも遊べる
 * - 音（［音を出す］の人だけ）：○のチャイム（続くほど高く。ドレミ…）・×のやわらかい音・ドレミの板・のこり時間の こつこつ
 * - 動き（requestAnimationFrame）は、遊んでいるあいだだけ。動く物は、CSS の変数（--x など）を 1 こまごとに書きかえて動かす
 * - 画面の点滅はしない（光る板も 1 秒に 3 回より少ない）。動きを減らす設定では、ぽんと出る動きを止め、落ちる物は、止まった絵で数える
 * - むずかしさは、手元の「ためし遊び」（人の手の遅れを入れた、自動の遊び手）で決めた（.work/agent-micro/）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Pixels, SPRITES, type SpriteName } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-micro.css";

/** ハート・何こごとに はやくなるか・いちばん はやい段・1 段で へる割合・ゆっくりの倍率 */
const [LIVES, UP_EVERY, LV_MAX, LV_STEP, SLOW] = [3, 4, 7, 0.05, 1.6];
/** おまけの 1 点（れんぞく）・きょうのおねがい・ひみつ・結果が出てから、次を始められるまで・知らせを出すまで（ミリ秒） */
const [BONUS, WISH, MASTER, ARM_MS] = [5, 10, 30, 900];

/* ───── 記録（その端末の localStorage の muchu-micro） ───── */

const KEY = "muchu-micro";
type Rec = { v: 1; best: number; plays: number };
const NONE: Rec = { v: 1, best: 0, plays: 0 };
let rec: Rec | null = null;
const subs = new Set<() => void>();
const whole = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 && x < 1e6 ? x : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { best?: unknown; plays?: unknown } | null;
    return { v: 1, best: whole(o?.best), plays: whole(o?.plays) };
  } catch {
    return NONE;
  }
}
const getRec = () => (rec ??= readRec());
function setRec(next: Rec, save: boolean) {
  rec = next;
  try {
    if (save) window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => e.key === KEY && setRec(readRec(), false);
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribe, getRec, () => NONE);

/* ───── 小さな道具（時刻・乱数は、押したときと、動きの中だけで呼ぶ） ───── */

const stamp = () => performance.now();
const rnd = () => Math.random();
const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(xs: readonly T[]) => xs[ri(0, xs.length - 1)];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
function shuf<T>(xs: readonly T[]) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = ri(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const css = (o: Record<string, string | number>) => o as CSSProperties;
/** 数と単位のあいだは、折り返さない空白 */
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** 字の幅（全角を 1 として）。1 行に入る字の大きさを決めるのに使う */
const wide = (s: string) => [...s].reduce((a, c) => a + (/[ -~\u00a0]/.test(c) ? 0.55 : 1), 0);
const tone = (n: number, kind: NoteKind, v: number, delay = 0) => {
  if (getSaved().sound) playNote({ n, kind, v }, undefined, undefined, delay);
};

/* ───── ドット絵（1 文字 1 マス。「.」は透明。色は sprites.tsx の PAL。c は CSS の color） ───── */

type Rows = readonly string[];
const art = (s: string): Rows => s.split("/");
const HEART = art(".kk...kk./kcck.kcck/kcwckccck/kccccccck/.kccccck./..kccck../...kck.../....k....");
const ARROW = art(".....k...../....kck..../...kccck.../..kccccck../.kccccccck./kkkkccckkkk/...kccck.../...kccck.../...kccck.../...kkkkk...");
const SNOW = art("..kkkkk../.kwwwwwk./kwwwwwwwk/kwwwwwwwk/kwwwwwwwk/kwwwwwwlk/kwwwwwllk/.kwwlllk./..kkkkk..");
const FLAG = art("kkkkkkkk./kccccccck/kccccccck/kccccccck/kkkkkkkk./kk......./kk......./kk......./kk.......");
const AMIDA = art("k....k....k/kkkkkk....k/k....k....k/k....kkkkkk/k....k....k/kkkkkk....k/k....k....k/k....k...yy/k....k...yy");
const LAMP = art("....kkkkk..../....kdddk..../...kkkkkkk.../..kccccccck../.kccccccccck./.kmmmmmmmmmk./kccccccccccck/kccccccccccck/kmmmmmmmmmmmk/kccccccccccck/kccccccccccck/.kmmmmmmmmmk./.kccccccccck./..kccccccck../...kkkkkkk.../....kdddk..../....kkkkk....");
const SHIRO: Rows = SPRITES.shiro;
const alt = (m: Record<number, string>, base: Rows = SHIRO): Rows => base.map((r, i) => m[i] ?? r);
/** しろの顔（うれしい・しょんぼり）。c はほっぺ */
const HAPPY = alt({ 8: "....kwwwwkwkkwkk..", 9: "....kwwwcwwwwwck..", 10: "....kwwwwwkkkwwk..", 11: "...kkwwwwwwkwwwkk." });
const SAD = alt({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwwwkkwkkwk..", 9: "....kwwwwwwwwwsk..", 10: "....kwwwwwwkkwwk..", 11: "...kkwwwwwkwwkwkk." });
/** くろ（しろの まねっこ）・しろに にた子（はちまきなし・くろいはちまき・ぼうし・サングラス・みみ・くろ） */
const KURO = alt({ 7: ".k..kdddddwddwdk..", 8: "....kdddddwddwdk..", 10: "....kddddddwwddk.." }, SHIRO.map((r) => r.replace(/w/g, "d").replace(/l/g, "m")));
const ALIKE: readonly Rows[] = [
  alt({ 3: "....kwwwwwwwwwwk..", 4: "....kwwwwwwwwwwk..", 5: "....kwwwwwwwwwwk..", 6: "....kwwwwwwwwwwk..", 7: "....kwwwwwkwwkwk.." }),
  alt({ 4: ".kdddddddddddddk..", 5: "kddkmmmmmmmmmmmk..", 6: "kdk.kwwwwwwwwwwk.." }),
  alt({ 0: ".....kkkkkkkkk....", 1: ".....kdddddddk....", 2: ".....kdddddddk....", 3: ".....krrrrrrrk....", 4: "..kkkkkkkkkkkkkkk.", 5: "..kdddddddddddddk.", 6: "..kkkkkkkkkkkkkkk.", 7: "....kwwwwwkwwkwk.." }),
  alt({ 7: ".k..kwwwkkkkkkkk..", 8: "....kwwwkddkddkk..", 9: "....kwwwwkkwkkwk.." }),
  alt({ 0: "....kk......kk....", 1: "....kwk....kwk....", 2: "....kwwkkkkwwlk..." }),
  KURO,
];
const shiro = (mark: boolean | null) => (mark === null ? SHIRO : mark ? HAPPY : SAD);

/** バンダナの 8 色と、色ごとの形（色が見分けにくい人も、形でわかるように） */
const HUES = [
  { hex: "#e2453c", name: "赤", kana: "あか", mark: art("..ccc../.ccccc./ccccccc/ccccccc/ccccccc/.ccccc./..ccc..") },
  { hex: "#f39a2b", name: "オレンジ", kana: "オレンジ", mark: art("...c.../..ccc../..ccc../.ccccc./.ccccc./ccccccc/ccccccc") },
  { hex: "#f7d03a", name: "黄色", kana: "きいろ", mark: art("...c.../...c.../ccccccc/.ccccc./..ccc../.cc.cc./.c...c.") },
  { hex: "#5fbe85", name: "緑", kana: "みどり", mark: art("ccccccc/ccccccc/ccccccc/ccccccc/ccccccc/ccccccc/ccccccc") },
  { hex: "#7fd0f5", name: "水色", kana: "みずいろ", mark: art("...c.../..ccc../..ccc../.ccccc./ccccccc/ccccccc/.ccccc.") },
  { hex: "#3b5cc4", name: "青", kana: "あお", mark: art("...c.../..ccc../.ccccc./ccccccc/.ccccc./..ccc../...c...") },
  { hex: "#8e7cf0", name: "紫", kana: "むらさき", mark: art("..ccc../..ccc../ccccccc/ccccccc/ccccccc/..ccc../..ccc..") },
  { hex: "#ee82b4", name: "ピンク", kana: "ピンク", mark: art(".cc.cc./ccccccc/ccccccc/ccccccc/.ccccc./..ccc../...c...") },
] as const;
/** 文字の色をえらぶゲームで使う色（見まちがえにくいもの） */
const INKS = [0, 2, 3, 4, 5, 7] as const;
const DOREMI = ["ド", "レ", "ミ", "ファ"] as const;

/** おぼえる絵（名前は読み上げ用）・かげで見分けられる絵と その かげ */
const PIC_NAMES = {
  controller: "コントローラー", camera: "カメラ", guitar: "ギター", note: "おんぷ", trophy: "トロフィー", crown: "王かん", tree: "ツリー",
  mic: "マイク", hourglass: "すな時計", hat: "ぼうし", watch: "ストップウォッチ", loupe: "虫めがね", skate: "スケボー", book: "本", dice: "さいころ",
} as const satisfies Partial<Record<SpriteName, string>>;
type Pic = keyof typeof PIC_NAMES;
const PICS = Object.keys(PIC_NAMES) as Pic[];
const SHAPES = PICS.filter((p) => p !== "book" && p !== "dice");
const SHADE = new Map<Pic, Rows>(SHAPES.map((p) => [p, SPRITES[p].map((r) => r.replace(/[^.]/g, "k"))]));
const shade = (p: Pic) => SHADE.get(p) ?? SNOW;

/* ───── 小さなゲーム（make：問題を作る・step：押した／時間がたった・view：描く。どれも、画面の部品とは別の、ただの関数） ───── */

/** 上・右・下・左 */
type Dir = 0 | 1 | 2 | 3;
const DIRS = ["上", "右", "下", "左"] as const;
type In = { k: "pick"; i: number } | { k: "dir"; d: Dir } | { k: "down" } | { k: "up" } | { k: "tick" };
/** 描くときの手がかり：on＝答えてよい（おぼえる時間が終わった）・mark＝せいかい／はずれ（決まったあと） */
type Vx = { on: boolean; mark: boolean | null };
class End<S> {
  constructor(readonly ok: boolean, readonly s: S, readonly note: string) {}
}
const win = <S,>(s: S) => new End(true, s, "");
const miss = <S,>(s: S, note = "") => new End(false, s, note);
type Mg<S> = {
  /** how・keys：指やマウス・キーボードでの操作。time：答える時間（ミリ秒。はやさ 1 のとき）。stay：時間いっぱい もちこたえたら クリア。swipe：スワイプで遊ぶ */
  name: string; icon: Rows; tint?: string; how: string; keys: string; time: number | ((s: S) => number); stay?: true; swipe?: true;
  /** say：大きな 1 行の指示。lead：おぼえる時間（ミリ秒。このあいだ、時間の帯は へらない） */
  say: (s: S) => string;
  lead?: (s: S) => number;
  /** 問題を作る（lv：はやさの段・k：時間の倍率・calm：動きを減らす設定） */
  make: (c: { lv: number; k: number; calm: boolean }) => S;
  step: (s: S, i: In, t: number) => S | End<S>;
  /** 数字キーの意味（なければ、1 が 0 番）・1 こまごとに書きかえる CSS の変数・音 */
  digit?: (s: S, n: number) => number;
  vars?: (s: S, t: number) => Record<string, number>;
  sfx?: (a: S, b: S) => void;
  view: (s: S, v: Vx) => ReactNode;
};
const mg = <S,>(d: Mg<S>) => d as unknown as Mg<unknown>;

/** えらぶゲームの形：答え・えらんだもの・いくつから */
type Ask = { ans: number; got: number; size: number };
const ask = (size: number): Ask => ({ ans: ri(0, size - 1), got: -1, size });
function choose<S extends Ask>(s: S, i: In): S | End<S> {
  if (i.k !== "pick" || i.i < 0 || i.i >= s.size) return s;
  return i.i === s.ans ? win({ ...s, got: i.i }) : miss({ ...s, got: i.i }, "せいかいは これ！");
}
/** 押す札（i は番号・d は向き。k はキーの名前） */
function Btn({ i, d, k, label, cls, style, children }: { i?: number; d?: number; k?: string | number; label: string; cls?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <button type="button" data-i={i} data-d={d} aria-label={label} className={cls} style={style}>
      {children}
      {k !== undefined && <kbd aria-hidden="true">{k}</kbd>}
    </button>
  );
}
const markCls = (ans: boolean, bad: boolean) => (ans ? " is-ans" : bad ? " is-bad" : "");
/** えらぶ札（keys：札のすみに出すキーの名前。ふつうは数字キー）。決まったら、正しい札に輪・まちがえた札はうすく */
const NUMS: readonly (string | number)[] = range(9).map((i) => i + 1);
const picks = (s: Ask, v: Vx, cols: number, labels: string[], items: ReactNode[], cls = "", keys = NUMS) => (
  <div className={`hs-mg-picks ${cls}`} style={css({ "--cols": cols })}>
    {items.map((x, i) => <Btn key={i} i={i} k={keys[i]} label={labels[i]} cls={`hs-mg-pick${markCls(v.mark !== null && i === s.ans, v.mark === false && i === s.got)}`}>{x}</Btn>)}
  </div>
);
const pic = (p: SpriteName, cls = "") => <span key={p} className={`hs-mg-pic ${cls}`}><Pixels rows={SPRITES[p]} size={64} /></span>;
const dots = (n: number, of: number) => <p className="hs-mg-dots" aria-hidden="true">{range(of).map((i) => <i key={i} className={i < n ? "is-on" : undefined} />)}</p>;

/** いったりきたり（0 → 1 → 0） */
const tri = (u: number) => 1 - Math.abs((((u % 2) + 2) % 2) - 1);
/** とめろ：★のはば（片側）・はなせ：あふれるまでと★の所・よけろ：落ちる時間 */
const [ZONE, FILL, STAR_A, STAR_B, DROP] = [0.13, 1500, 0.6, 0.86, 1150];
const amidaEnd = (rungs: readonly number[], p: number) => rungs.reduce((x, l) => (x === l ? l + 1 : x === l + 1 ? l : x), p);
/** ちがう字（よく似た 2 つ）・むきのちがう絵 */
const PAIRS = ["めぬ", "わね", "さち", "はほ", "るろ", "きさ", "大犬", "白日", "木本", "石右", "牛午", "目日"] as const;
const TURNS = ["guitar", "hand", "loupe", "shiro", "note"] as const satisfies readonly SpriteName[];

const GAMES = {
  // 手や目のはやさには かぎりがあるので、いちばん はやいときも 短くしすぎない（連打 3.4 秒・やじるし 3.2 秒・あみだ 4 秒・しろが出ている 0.76 秒・数えるものの間 0.23 秒・光る板 0.38 秒より長く）
  renda: mg<{ n: number; c: number; lim: number }>({
    name: "たたけ！", icon: SPRITES.bandana, tint: "#e2453c", how: "バンダナを 10\u00a0回 たたく", keys: "スペース", time: (s) => s.lim,
    say: () => "10\u00a0回 たたけ！",
    make: ({ k }) => ({ n: 0, c: ri(0, 7), lim: Math.max(4800, 3400 / k) }),
    step: (s, i) => (i.k !== "down" && i.k !== "pick" ? s : s.n + 1 >= 10 ? win({ ...s, n: 10 }) : { ...s, n: s.n + 1 }),
    sfx: (_, b) => tone(SCALE[b.n % 8], "pop", 0.4),
    view: (s) => (
      <div className="hs-mg-mid">
        <span key={s.n} className="hs-mg-band" style={css({ "--p": pct(1 - s.n / 10) })}>
          <Pixels rows={SPRITES.bandana} size={170} style={{ color: "#fff" }} />
          <Pixels rows={SPRITES.bandana} size={170} style={{ color: HUES[s.c].hex }} className="is-dye" />
        </span>
        <p className="hs-mg-num"><b>{s.n}</b> / 10</p>
      </div>
    ),
  }),
  // 光るまでは、いつも 0.8〜1.8 秒（はやさに よらない）。光ってからは、いちばん はやいときも 0.68 秒より長い
  hikari: mg<{ at: number; lim: number; lit: boolean }>({
    name: "ひかったら おせ", icon: LAMP, tint: "#f7d03a", how: "ちょうちんが ひかったら 画面を おす", keys: "スペース", time: (s) => s.lim,
    say: () => "ひかったら すぐ おせ！",
    make: ({ k }) => ({ at: ri(800, 1800) / k, lim: 1800 / k + 1050, lit: false }),
    step: (s, i, t) => {
      if (i.k === "tick") return !s.lit && t >= s.at ? { ...s, lit: true } : s;
      return i.k !== "down" && i.k !== "pick" ? s : s.lit ? win(s) : miss(s, "はやすぎ！");
    },
    sfx: () => tone(12, "bell", 0.4),
    view: (s) => (
      <div className={`hs-mg-mid hs-mg-lamp${s.lit ? " is-lit" : ""}`}>
        <Pixels rows={LAMP} size={120} />
        <p className="hs-mg-num">{s.lit ? <b>いま！</b> : "まってね…"}</p>
      </div>
    ),
  }),
  tomero: mg<{ u: number; x: number | null }>({
    name: "★で とめろ", icon: SPRITES.watch, how: "しろが ★に きたら 画面を おす", keys: "スペース", time: 5000,
    say: () => "★で しろを とめろ！",
    make: () => ({ u: ri(0, 1), x: null }),
    step: (s, i, t) => {
      if (i.k !== "down" && i.k !== "pick") return s;
      const x = tri(s.u + t / 1250);
      return Math.abs(x - 0.5) <= ZONE ? win({ ...s, x }) : miss({ ...s, x }, "ずれちゃった！");
    },
    vars: (s, t) => ({ "--x": s.x ?? tri(s.u + t / 1250) }),
    view: (_, v) => (
      <>
        <span className="hs-mg-zone" style={{ left: pct(0.08 + (0.5 - ZONE) * 0.84), width: pct(ZONE * 1.68) }}>★</span>
        <span className="hs-mg-rail" />
        <span className="hs-mg-runner"><Pixels rows={shiro(v.mark)} size={72} /></span>
      </>
    ),
  }),
  hanase: mg<{ t0: number | null; v: number | null }>({
    name: "★で はなせ", icon: SPRITES.hand, how: "おしたまま、★まで きたら はなす", keys: "スペースを おしたまま → はなす", time: 5000,
    say: () => "おして ★で はなせ！",
    make: () => ({ t0: null, v: null }),
    step: (s, i, t) => {
      if (s.t0 === null) return i.k === "down" ? { ...s, t0: t } : s;
      const v = (t - s.t0) / FILL;
      if (i.k === "up") return v < STAR_A ? miss({ ...s, v }, "はやすぎ！") : v <= STAR_B ? win({ ...s, v }) : miss({ ...s, v }, "おそすぎ！");
      return v >= 1 ? miss({ ...s, v: 1 }, "あふれた！") : s;
    },
    vars: (s, t) => ({ "--v": s.v ?? (s.t0 === null ? 0 : Math.min(1, (t - s.t0) / FILL)) }),
    view: (s, v) => (
      <>
        <span className="hs-mg-tube" style={css({ "--a": pct(STAR_A), "--b": pct(STAR_B - STAR_A) })}><i /><b>★</b></span>
        <span className={`hs-mg-push${s.t0 !== null && v.mark === null ? " is-down" : ""}`}>{s.t0 === null ? "おしたまま" : v.mark === null ? "★で はなす！" : "はなした"}</span>
      </>
    ),
  }),
  // 1 つ（l が -1。いま いる道を ねらう）と 2 つ（-2。となりの道が 1 つ あく）を、かわりばんこに。どちらも、落ちはじめるときに 道を決める（いつも 1 歩で よけられる）
  yuki: mg<{ lane: number; balls: { l: number; at: number }[]; hit: boolean }>({
    name: "ゆき玉を よけろ", icon: SNOW, how: "にげる 道を おす", keys: "← →", time: 4500, stay: true,
    say: () => "ゆき玉を よけろ！",
    make: () => ({ lane: 1, hit: false, balls: range(5).flatMap((w) => range(1 + (w % 2)).map(() => ({ l: w % 2 ? -2 : -1, at: 350 + w * 700 }))) }),
    step: (s, i, t) => {
      if (i.k === "pick") return i.i > 2 ? s : { ...s, lane: i.i };
      if (i.k === "dir") return i.d === 1 ? { ...s, lane: Math.min(2, s.lane + 1) } : i.d === 3 ? { ...s, lane: Math.max(0, s.lane - 1) } : s;
      if (i.k !== "tick") return s;
      if (s.balls.some((b) => b.l === s.lane && t - b.at > DROP * 0.78 && t - b.at < DROP * 0.92)) return miss({ ...s, hit: true }, "あたった！");
      if (!s.balls.some((b) => b.l < 0 && t >= b.at)) return s;
      const open = s.lane === 1 ? pick([0, 2]) : 1;
      const two = [0, 1, 2].filter((l) => l !== open);
      return { ...s, balls: s.balls.map((b) => (b.l >= 0 || t < b.at ? b : { ...b, l: b.l === -1 ? s.lane : (two.pop() ?? 0) })) };
    },
    vars: (s, t) => Object.fromEntries(s.balls.map((b, j) => [`--y${j}`, (t - b.at) / DROP])),
    view: (s, v) => (
      <>
        <div className="hs-mg-lanes">{["左", "まん中", "右"].map((n, i) => <Btn key={n} i={i} label={`${n}の 道へ`} />)}</div>
        {s.balls.map((b, j) => b.l >= 0 && <span key={j} className="hs-mg-snow" style={{ left: pct((b.l * 2 + 1) / 6), top: `calc(var(--y${j}, -1) * 100%)` }}><Pixels rows={SNOW} size={44} /></span>)}
        <span className="hs-mg-me" style={{ left: pct((s.lane * 2 + 1) / 6) }}><Pixels rows={s.hit ? SAD : shiro(v.mark)} size={56} /></span>
      </>
    ),
  }),
  yaji: mg<{ q: number[]; i: number; rev: boolean; lim: number }>({
    name: "やじるしの むきに", icon: ARROW, tint: "#3b5cc4", how: "スワイプか、外の やじるしを おす", keys: "矢印キー", time: (s) => s.lim, swipe: true,
    say: (s) => (s.rev ? "やじるしと はんたいに！" : "やじるしの むきに！"),
    make: ({ lv, k }) => ({ q: range(3).map(() => ri(0, 3)), i: 0, rev: lv > 0 && rnd() < 0.4, lim: Math.max(4300, 3200 / k) }),
    step: (s, i) => {
      if (i.k !== "dir") return s;
      if (i.d !== (s.rev ? (s.q[s.i] + 2) % 4 : s.q[s.i])) return miss(s, "ちがう むき！");
      return s.i + 1 >= s.q.length ? win({ ...s, i: s.i + 1 }) : { ...s, i: s.i + 1 };
    },
    sfx: (_, b) => tone(SCALE[b.i * 2], "chip", 0.4),
    view: (s) => {
      const d = s.q[Math.min(s.i, s.q.length - 1)];
      return (
        <div className="hs-mg-cross">
          {DIRS.map((n, i) => <Btn key={n} d={i} label={n} cls="hs-mg-arw"><Pixels rows={ARROW} size={26} style={{ rotate: `${i * 90}deg` }} /></Btn>)}
          <div className="hs-mg-core">
            <span key={s.i} className={`hs-mg-big${s.rev ? " is-rev" : ""}`}><Pixels rows={ARROW} size={110} label={`やじるし：${DIRS[d]}`} style={{ rotate: `${d * 90}deg` }} /></span>
            {s.rev && <p className="hs-mg-rev">はんたい</p>}
            {dots(s.i, s.q.length)}
          </div>
        </div>
      );
    },
  }),
  junban: mg<{ at: number[]; n: number; bad: number }>({
    name: "1 → 2 → 3 → 4", icon: SPRITES.dice, how: "1\u00a0から じゅんに おす", keys: "矢印キー（上・下・左・右の 札）", time: 4300,
    say: () => "1 → 2 → 3 → 4！",
    digit: () => -1,
    make: () => ({ at: shuf([1, 2, 3, 4]), n: 0, bad: -1 }),
    step: (s, i) => {
      const d = i.k === "dir" ? i.d : i.k === "pick" ? i.i : -1;
      if (d < 0 || d > 3 || s.at[d] <= s.n) return s;
      if (s.at[d] !== s.n + 1) return miss({ ...s, bad: d }, `つぎは ${s.n + 1}`);
      return s.n + 1 >= 4 ? win({ ...s, n: 4 }) : { ...s, n: s.n + 1 };
    },
    sfx: (_, b) => tone(SCALE[b.n], "box", 0.45),
    view: (s, v) => (
      <div className="hs-mg-cross is-num">
        {s.at.map((n, d) => <Btn key={d} i={d} k={"↑→↓←"[d]} label={`${n}`} cls={`hs-mg-pick${n <= s.n ? " is-off" : markCls(v.mark === false && n === s.n + 1, s.bad === d)}`}>{n}</Btn>)}
        <div className="hs-mg-core"><Pixels rows={shiro(v.mark)} size={64} /></div>
      </div>
    ),
  }),
  doremi: mg<{ seq: number[]; len: number; i: number; lit: number; bad: number }>({
    name: "おなじ じゅんに", icon: SPRITES.note, how: "ひかった じゅんに おす", keys: "1〜4", time: 4300,
    say: () => "おなじ じゅんに おせ！",
    lead: (s) => 350 + s.seq.length * s.len,
    make: ({ lv, k }) => {
      const seq = [ri(0, 3)];
      while (seq.length < (lv < 3 ? 3 : 4)) seq.push((seq[seq.length - 1] + ri(1, 3)) % 4);
      return { seq, len: Math.max(540, 380 / k), i: 0, lit: -1, bad: -1 };
    },
    step: (s, i, t) => {
      if (i.k === "tick") {
        const j = Math.floor((t - 350) / s.len);
        const lit = t >= 350 && j < s.seq.length && t - 350 - j * s.len < s.len * 0.72 ? s.seq[j] : -1;
        return lit === s.lit ? s : { ...s, lit };
      }
      if (i.k !== "pick" || i.i > 3 || i.i < 0) return s;
      if (i.i !== s.seq[s.i]) return miss({ ...s, bad: i.i }, `「${DOREMI[s.seq[s.i]]}」だった`);
      return s.i + 1 >= s.seq.length ? win({ ...s, i: s.i + 1 }) : { ...s, i: s.i + 1 };
    },
    sfx: (a, b) => {
      if (b.lit >= 0) tone(SCALE[b.lit], "box", 0.5);
      else if (b.i > a.i) tone(SCALE[b.seq[a.i]], "box", 0.5);
    },
    view: (s, v) => (
      <div className="hs-mg-mid">
        <div className="hs-mg-pads">
          {DOREMI.map((n, i) => (
            <Btn key={n} i={i} k={i + 1} label={n} cls={`hs-mg-keyb${s.lit === i ? " is-lit" : ""}${markCls(v.mark === false && s.seq[s.i] === i, s.bad === i)}`} style={css({ "--c": HUES[i].hex })}>
              <Pixels rows={HUES[i].mark} size={28} />
              <b>{n}</b>
            </Btn>
          ))}
        </div>
        {dots(s.i, s.seq.length)}
      </div>
    ),
  }),
  hyoko: mg<{ len: number; need: number; pops: { h: number; bad: boolean }[]; i: number; hit: boolean; got: number }>({
    name: "しろだけ タッチ", icon: KURO, how: "出てきた しろを おす（くろは だめ）", keys: "1〜4", time: (s) => s.len * 5,
    say: (s) => `しろだけ ${nb(s.need, "回")} タッチ！`,
    make: ({ lv, k }) => {
      const bad = ri(1, 3);
      let h = ri(0, 3);
      return { len: Math.max(1000, 760 / k), need: lv < 4 ? 3 : 2, pops: range(5).map((i) => ({ h: (h = (h + ri(1, 3)) % 4), bad: i === bad })), i: 0, hit: false, got: 0 };
    },
    step: (s, i, t) => {
      const j = Math.min(s.pops.length - 1, Math.floor(t / s.len));
      if (i.k === "tick") return j === s.i ? s : { ...s, i: j, hit: false };
      const p = s.pops[s.i];
      if (i.k !== "pick" || s.hit || i.i !== p.h) return s;
      if (p.bad) return miss({ ...s, hit: true }, "くろだった！");
      const z = { ...s, got: s.got + 1, hit: true };
      return z.got >= s.need ? win(z) : z;
    },
    sfx: (a, b) => b.got > a.got && tone(SCALE[b.got * 2], "pop", 0.5),
    view: (s) => {
      const p = s.pops[s.i];
      return (
        <>
          <div className="hs-mg-holes">
            {range(4).map((h) => (
              <Btn key={h} i={h} k={h + 1} label={h === p.h ? (p.bad ? "くろ" : "しろ") : "あな"}>
                {h === p.h && <span key={s.i} className={`hs-mg-pop${s.hit ? " is-hit" : ""}`}><Pixels rows={p.bad ? KURO : s.hit ? HAPPY : SHIRO} size={72} /></span>}
              </Btn>
            ))}
          </div>
          <span className="hs-mg-got">{dots(s.got, s.need)}</span>
        </>
      );
    },
  }),
  iro: mg<Ask & { word: number; opts: number[] }>({
    name: "文字の 色は どれ", icon: SPRITES.paint, how: "文字と おなじ 色を おす", keys: "1〜4", time: 4200,
    say: () => "文字の 色は どれ？",
    make: () => {
      const a = ask(4);
      const opts = shuf(INKS).slice(0, 4);
      return { ...a, opts, word: pick(opts.filter((_, i) => i !== a.ans)) };
    },
    step: choose,
    view: (s, v) => {
      const ink = HUES[s.opts[s.ans]];
      return (
        <div className="hs-mg-duo">
          <p className="hs-mg-word" style={{ color: ink.hex }}>
            <b>{HUES[s.word].kana}</b>
            <span aria-hidden="true">{range(3).map((i) => <Pixels key={i} rows={ink.mark} size={18} />)}</span>
          </p>
          {picks(s, v, 4, s.opts.map((o) => HUES[o].name), s.opts.map((o) => <span key={o} className="hs-mg-sw" style={{ background: HUES[o].hex }}><Pixels rows={HUES[o].mark} size={26} /></span>))}
        </div>
      );
    },
  }),
  shiro: mg<Ask & { who: number[] }>({
    name: "しろは どれ", icon: SHIRO, how: "白い はちまきの しろを おす", keys: "1〜6", time: 4200,
    say: () => "しろは どれ？",
    make: () => {
      const a = ask(6);
      const who = shuf(range(ALIKE.length)).slice(0, 5);
      who.splice(a.ans, 0, -1);
      return { ...a, who };
    },
    step: choose,
    view: (s, v) => picks(s, v, 3, s.who.map((w) => (w < 0 ? "しろ" : "にた子")), s.who.map((w, i) => <Pixels key={i} rows={w < 0 ? SHIRO : ALIKE[w]} size={64} />)),
  }),
  kazoe: mg<Ask & { n: number; opts: number[]; xs: number[]; ys: number[]; ts: number[]; fall: number; p: SpriteName; calm: boolean }>({
    name: "何こ おちた", icon: SPRITES.ball, how: "かぞえて、数を おす", keys: "数字キー", time: 3800,
    say: (s) => (s.calm ? "何こ あった？" : "何こ おちた？"),
    lead: (s) => (s.calm ? 1900 : s.ts[s.n - 1] + s.fall),
    make: ({ lv, k, calm }) => {
      const n = ri(3, lv < 2 ? 5 : 7);
      const a = ask(4);
      const lo = Math.max(1, n - a.ans);
      const cells = shuf(range(10));
      let x = ri(0, 4);
      const xs = range(n).map((i) => ((calm ? cells[i] % 5 : (x = (x + ri(1, 4)) % 5)) + 0.5) / 5);
      return { ...a, ans: n - lo, n, opts: range(4).map((i) => lo + i), xs, ys: cells.map((c) => (c < 5 ? 0.3 : 0.7)), ts: range(n).map((i) => 100 + i * Math.max(300, 230 / k)), fall: Math.max(1100, 850 / k), p: pick(["ball", "dice", "note", "crown"] as const), calm };
    },
    step: choose,
    digit: (s, n) => s.opts.indexOf(n),
    vars: (s, t) => (s.calm ? {} : Object.fromEntries(s.ts.map((at, j) => [`--y${j}`, (t - at) / s.fall]))),
    view: (s, v) =>
      v.on ? (
        <div className="hs-mg-duo is-ask">
          <p className="hs-mg-num">ぜんぶで？</p>
          {picks(s, v, 4, s.opts.map((n) => nb(n, "こ")), s.opts, "is-big", [])}
        </div>
      ) : (
        s.xs.map((x, j) => <span key={j} className="hs-mg-fall" style={{ left: pct(x), top: s.calm ? pct(s.ys[j]) : `calc(var(--y${j}, -1) * 124% - 12%)` }}>{pic(s.p)}</span>)
      ),
  }),
  oboe: mg<Ask & { show: Pic[]; opts: Pic[] }>({
    name: "見た 絵は どれ", icon: SPRITES.camera, how: "おぼえて、見た 絵を おす", keys: "1〜4", time: 3800,
    say: () => "見た 絵は どれ？",
    lead: (s) => (s.show.length > 1 ? 2100 : 1300),
    make: ({ lv }) => {
      const a = ask(4);
      const m = lv < 1 ? 1 : 3;
      const ps = shuf(PICS);
      const opts = ps.slice(m, m + 3);
      opts.splice(a.ans, 0, ps[ri(0, m - 1)]);
      return { ...a, show: ps.slice(0, m), opts };
    },
    step: choose,
    view: (s, v) =>
      v.on ? (
        picks(s, v, 2, s.opts.map((p) => PIC_NAMES[p]), s.opts.map((p) => pic(p)))
      ) : (
        <div className="hs-mg-cards">{s.show.map((p) => <span key={p} className="hs-mg-photo"><Pixels rows={SPRITES[p]} size={90} label={PIC_NAMES[p]} /></span>)}</div>
      ),
  }),
  chigau: mg<Ask & { a: string; b: string; turn: boolean }>({
    name: "ちがうのは どれ", icon: SPRITES.loupe, how: "1\u00a0つだけ ちがう ものを おす", keys: "1〜9", time: 4700,
    say: () => "ちがうのは どれ？",
    make: ({ lv }) => {
      const turn = rnd() < 0.4;
      const p = pick(PAIRS);
      const f = ri(0, 1);
      return { ...ask(lv < 1 ? 6 : 9), turn, a: turn ? pick(TURNS) : p[f], b: p[1 - f] };
    },
    step: choose,
    view: (s, v) => {
      const odd = (i: number) => i === s.ans;
      const of = range(s.size);
      return picks(s, v, 3, of.map((i) => (s.turn ? (odd(i) ? "左むき" : "右むき") : odd(i) ? s.b : s.a)), of.map((i) => (s.turn ? pic(s.a as SpriteName, odd(i) ? "is-flip" : "") : odd(i) ? s.b : s.a)), "is-odd");
    },
  }),
  kurabe: mg<Ask & { ns: number[]; cells: number[][]; less: boolean; c: number }>({
    name: "多いのは どっち", icon: SPRITES.cube, how: "左か 右を おす", keys: "← →", time: 4000,
    say: (s) => (s.less ? "少ないのは どっち？" : "多いのは どっち？"),
    make: ({ lv }) => {
      const a = ask(2);
      const less = rnd() < 0.4;
      const lo = ri(3, lv < 2 ? 6 : 8);
      const ns = [lo, lo + (lv < 2 ? 3 : 2)];
      if ((a.ans === 0) !== less) ns.reverse();
      return { ...a, less, ns, cells: ns.map((n) => shuf(range(16)).slice(0, n)), c: ri(0, 7) };
    },
    step: (s, i) => choose(s, i.k === "dir" ? { k: "pick", i: i.d === 3 ? 0 : i.d === 1 ? 1 : -1 } : i),
    view: (s, v) =>
      picks(s, v, 2, s.ns.map((n, i) => `${i ? "右" : "左"}（${nb(n, "こ")}）`), s.cells.map((cs, i) => (
        <span key={i} className="hs-mg-grid" style={{ color: HUES[s.c].hex }}>{range(16).map((c) => <i key={c}>{cs.includes(c) && <Pixels rows={HUES[s.c].mark} size={22} />}</i>)}</span>
      )), "", ["←", "→"]),
  }),
  kage: mg<Ask & { opts: Pic[] }>({
    name: "この かげは どれ", icon: shade("guitar"), how: "かげと おなじ 絵を おす", keys: "1〜4", time: 4200,
    say: () => "この かげは どれ？",
    make: () => ({ ...ask(4), opts: shuf(SHAPES).slice(0, 4) }),
    step: choose,
    view: (s, v) => (
      <div className="hs-mg-duo">
        <span className="hs-mg-shade"><Pixels rows={shade(s.opts[s.ans])} size={110} /></span>
        {picks(s, v, 4, s.opts.map((p) => PIC_NAMES[p]), s.opts.map((p) => pic(p)))}
      </div>
    ),
  }),
  amida: mg<Ask & { rungs: number[]; goal: number; lim: number }>({
    name: "あみだくじ", icon: AMIDA, how: "★に つく 道の 番号を おす", keys: "1〜3", time: (s) => s.lim,
    say: () => "★に つくのは どれ？",
    make: ({ lv, k }) => {
      const first = ri(0, 1);
      const rungs = [first, 1 - first, ...range(lv < 2 ? 1 : 2).map(() => ri(0, 1))];
      const goal = ri(0, 2);
      return { ans: range(3).findIndex((p) => amidaEnd(rungs, p) === goal), got: -1, size: 3, rungs, goal, lim: Math.max(5000, 4000 / k) };
    },
    step: choose,
    view: (s, v) => {
      const y = (j: number) => (100 * (j + 1)) / (s.rungs.length + 1);
      const x = (l: number) => 50 + l * 100;
      let at = s.ans;
      const way = s.rungs.reduce((d, l, j) => (at !== l && at !== l + 1 ? d : `${d}V${y(j)}H${x((at = at === l ? l + 1 : l))}`), `M${x(s.ans)} 0`) + "V100";
      return (
        <div className="hs-mg-amida">
          {picks(s, v, 3, range(3).map((i) => `${i + 1}\u00a0の 道`), [1, 2, 3], "", [])}
          <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={range(3).map((l) => `M${x(l)} 0V100`).join("") + s.rungs.map((l, j) => `M${x(l)} ${y(j)}H${x(l + 1)}`).join("")} />
            {v.mark !== null && <path d={way} className="is-way" />}
          </svg>
          <p aria-hidden="true">{range(3).map((l) => <span key={l}>{l === s.goal ? "★" : "・"}</span>)}</p>
        </div>
      );
    },
  }),
  // はたのかたむき a（1 をこえたら たおれる）は、かたむいた分だけ どんどん かたむく（風 w は、はじめは弱い）。押すと、その向きへ ぐっと もどる（p は、これから動く分）。m は 1 こまごとに書きかえる
  taosuna: mg<{ m: { a: number; p: number; t: number; w: number } }>({
    name: "はたを たおすな", icon: FLAG, tint: "#ee82b4", how: "かたむいたら、反対がわを おす", keys: "← →", time: 4300, stay: true,
    say: () => "はたを たおすな！",
    make: () => ({ m: { a: pick([-0.18, 0.18]), p: 0, t: 0, w: rnd() * 6 } }),
    step: (s, i, t) => {
      const m = s.m;
      if (i.k === "tick") {
        for (; m.t < t; m.t += 8) {
          const mv = m.p * 0.096;
          m.p -= mv;
          m.a += (m.a + 0.35 * Math.min(1, m.t / 1200) * Math.sin(m.t / 520 + m.w)) * 0.008 + mv;
        }
        return Math.abs(m.a) > 1 ? miss(s, "たおれた！") : s;
      }
      m.p += 0.36 * (i.k === "dir" ? [0, 1, 0, -1][i.d] : i.k === "pick" ? (i.i === 0 ? -1 : i.i === 1 ? 1 : 0) : 0);
      return s;
    },
    vars: (s) => ({ "--a": s.m.a }),
    view: (_, v) => (
      <>
        <div className="hs-mg-lanes is-two">{["左", "右"].map((n, i) => <Btn key={n} i={i} label={`${n}を おす`}><Pixels rows={ARROW} size={34} style={{ rotate: i ? "90deg" : "-90deg" }} /></Btn>)}</div>
        <span className="hs-mg-pole"><Pixels rows={SPRITES.bandana} size={64} /></span>
        <span className="hs-mg-me is-mid"><Pixels rows={shiro(v.mark)} size={64} /></span>
      </>
    ),
  }),
} satisfies Record<string, Mg<unknown>>;
type Id = keyof typeof GAMES;
const IDS = Object.keys(GAMES) as Id[];
/** はじめの 2 つは、この中から */
const EASY: readonly Id[] = ["renda", "kurabe", "shiro", "kage", "oboe"];

/* ───── 進める所（出る順・時計・点・ハート）。部品が動き出したときに 1 つ作る ───── */

type Ph = "idle" | "ready" | "play" | "mark" | "pause" | "over";
type Why = "hidden" | "away" | "show";
/** 画面に出す ようす（変わったときだけ、新しく作る）。n：出したゲームの通し番号・done：終わった数・won：クリアした数・lv：はやさの段・up：はやくなったところ・prev：前のベスト・armed：次を始められる */
type Snap = {
  ph: Ph; n: number; id: Id; s: unknown; on: boolean; ok: boolean; note: string; score: number; lives: number; streak: number;
  done: number; won: number; lv: number; up: boolean; slow: boolean; why: Why; prev: number; armed: boolean;
};
const IDLE: Snap = { ph: "idle", n: 0, id: "shiro", s: null, on: false, ok: false, note: "", score: 0, lives: LIVES, streak: 0, done: 0, won: 0, lv: 0, up: false, slow: false, why: "away", prev: 0, armed: true };
const isLive = (p: Ph) => p === "ready" || p === "play" || p === "mark";
const WHY: Record<Why, string> = { hidden: "ほかの 画面に 移ったので、止めました。", away: "遊ぶ所が 見えなくなったので、止めました。", show: "白紙の 演出が 始まったので、止めました。" };
const calmNow = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Run = ReturnType<typeof createRun>;
function createRun(field: HTMLElement, bar: HTMLElement, show: (s: Snap) => void) {
  let o = IDLE;
  let g = GAMES[o.id];
  let bag: Id[] = [];
  const met = new Set<Id>();
  /** T・wait：その場面になってからの時間と、場面の長さ（ミリ秒）。t・k・lim・lead：ゲームの中の時間・その進み方・答える時間・おぼえる時間。ticks：こつこつの数 */
  let T = 0, wait = 0, t = 0, k = 1, lim = 1, lead = 0, ticks = 0;
  let raf = 0, last = 0, beg = 0, arm = 0;
  let seen = true, dead = false, again = true;
  // 確かめる用（手元の画面だけ）
  let forced: Id | null = null, lvSet: number | null = null;

  const set = (p: Partial<Snap>) => {
    o = { ...o, ...p };
    if (dead) return;
    show(o);
    paint();
  };
  const stop = () => {
    window.cancelAnimationFrame(raf);
    raf = 0;
  };
  const kick = () => {
    if (!raf && !dead && isLive(o.ph)) raf = window.requestAnimationFrame(loop);
  };
  const left = () => (o.ph === "play" || o.ph === "mark" ? Math.max(0, Math.min(1, 1 - (t - lead) / lim)) : 1);
  /** 時間の帯と、動く物の場所 */
  function paint() {
    const p = left();
    bar.style.transform = `scaleX(${p.toFixed(4)})`;
    bar.dataset.low = p < 0.3 ? "1" : "0";
    const vs = isLive(o.ph) ? g.vars?.(o.s, t) : {};
    for (const key in vs) field.style.setProperty(key, vs[key].toFixed(4));
  }
  function nextId(): Id {
    if (forced) return forced;
    if (!bag.length) {
      const first = o.n === 0 ? shuf(EASY).slice(0, 2) : [];
      bag = [...first, ...shuf(IDS).filter((x) => !first.includes(x))];
      if (bag[0] === o.id && o.n > 0) bag.push(...bag.splice(0, 1));
    }
    return bag.shift() ?? "renda";
  }
  /** 次のゲームの指示を出す */
  function go(id: Id) {
    const lv = lvSet ?? (o.slow ? 0 : Math.min(LV_MAX, Math.floor(o.done / UP_EVERY)));
    k = o.slow ? SLOW : 1 - LV_STEP * lv;
    g = GAMES[id];
    const s = g.make({ lv, k, calm: calmNow() });
    lead = g.lead?.(s) ?? 0;
    lim = typeof g.time === "number" ? g.time : g.time(s);
    T = t = ticks = 0;
    const up = lv > o.lv && o.done > 0;
    // はじめて出るゲームと、はやくなったところは、少し長く
    wait = ((met.has(id) ? 1000 : 1300) + (up ? 500 : 0)) * (o.slow ? SLOW : 1);
    met.add(id);
    if (up) [0, 4, 7, 12].forEach((n, i) => tone(n, "chip", 0.34, i * 0.07));
    else tone(7, "chip", 0.22);
    set({ ph: "ready", n: o.n + 1, id, s, on: false, note: "", lv, up });
    kick();
  }
  function finish(ok: boolean, s: unknown, note: string) {
    const streak = ok ? o.streak + 1 : 0;
    const bonus = ok && streak % BONUS === 0 ? 1 : 0;
    T = 0;
    wait = (ok ? 620 + bonus * 400 : 1250) * (o.slow ? 1.35 : 1);
    if (ok) {
      const n = SCALE[(streak - 1) % 8];
      tone(n, "bell", 0.42);
      tone(n + 7, "box", 0.26, 0.08);
      if (bonus) [12, 16, 19].forEach((m, i) => tone(m, "chip", 0.26, 0.2 + i * 0.07));
    } else [-9, -12].forEach((m, i) => tone(m, "pluck", 0.3, i * 0.13));
    set({ ph: "mark", ok, s, on: true, streak, note: bonus ? `${nb(streak, "れんぞく！")} +1\u00a0点` : note, score: o.score + (ok ? 1 + bonus : 0), lives: o.lives - (ok ? 0 : 1), done: o.done + 1, won: o.won + (ok ? 1 : 0) });
  }
  function over() {
    stop();
    const pts = o.score;
    const r = getRec();
    setRec({ v: 1, best: Math.max(r.best, pts), plays: r.plays + 1 }, true);
    set({ ph: "over", prev: r.best, armed: false });
    (pts > r.best ? [0, 4, 7, 12, 16] : [7, 4, 0]).forEach((n, i) => tone(n, "box", 0.34, 0.1 + i * 0.1));
    arm = window.setTimeout(() => set({ armed: true }), ARM_MS);
    // きょうのおねがい・ひみつは、結果の画面が出てから（すぐ次を始めても、取り消さない）
    window.setTimeout(() => {
      if (pts >= WISH) track("micro");
      if (pts >= MASTER) unlock("micro");
    }, ARM_MS);
  }
  function put(i: In) {
    if (o.ph !== "play" || (i.k !== "tick" && !o.on)) return;
    const r = g.step(o.s, i, t);
    if (r instanceof End) finish(r.ok, r.s, r.note);
    else if (r !== o.s) {
      g.sfx?.(o.s, r);
      set({ s: r });
    }
  }
  function pause(why: Why) {
    if (!isLive(o.ph) || (why === "away" && stamp() - beg < 1000)) return;
    stop();
    if (o.ph === "mark" && o.lives <= 0) return over();
    again = o.ph !== "mark";
    set({ ph: "pause", why });
  }
  function loop(now: number) {
    raf = 0;
    if (dead || !isLive(o.ph)) return;
    // 始めてすぐは待つ（見える所まで、ページが動いているあいだ）
    if (!seen && now - beg > 1000) return pause("away");
    const dt = Math.min(100, Math.max(0, now - last));
    last = now;
    T += dt;
    if (o.ph === "play") {
      t += dt / k;
      put({ k: "tick" });
      if (o.ph === "play") {
        if (!o.on && t >= lead) set({ on: true });
        // のこり 30% から、こつ・こつ・こつ
        if (o.on && left() < 0.3 - ticks * 0.1) tone(ticks++ * 2, "pluck", 0.16);
        if (t - lead >= lim) finish(!!g.stay, o.s, g.stay ? "" : "時間ぎれ");
        else paint();
      }
    } else if (T >= wait) {
      if (o.ph === "ready") set({ ph: "play", on: lead === 0 });
      else if (o.lives > 0) go(nextId());
      else over();
    }
    kick();
  }

  return {
    live: () => isLive(o.ph),
    swipes: () => o.ph === "play" && !!g.swipe,
    start(slow: boolean) {
      if (dead || isLive(o.ph) || o.ph === "pause" || !o.armed) return false;
      bag = [];
      met.clear();
      beg = last = stamp();
      o = { ...IDLE, slow };
      go(nextId());
      return true;
    },
    put,
    digit: (n: number) => o.ph === "play" && put({ k: "pick", i: g.digit ? g.digit(o.s, n) : n - 1 }),
    pause,
    resume() {
      if (o.ph !== "pause") return;
      beg = last = stamp();
      go(again ? o.id : nextId());
    },
    quit() {
      if (!isLive(o.ph) && o.ph !== "pause") return;
      stop();
      if (o.score > 0) over();
      else set({ ...IDLE, slow: o.slow });
    },
    visible(v: boolean) {
      seen = v;
      if (!v) pause("away");
    },
    destroy() {
      dead = true;
      stop();
      window.clearTimeout(arm);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: {
      ids: IDS,
      peek: () => ({ ...o, t, T, k, lim, lead, left: left(), raf: raf !== 0 }),
      force: (id: Id | null) => (forced = id),
      level: (n: number | null) => (lvSet = n),
      win: () => o.ph === "play" && finish(true, o.s, ""),
      lose: () => o.ph === "play" && finish(false, o.s, ""),
      skip: () => (wait = 0),
      set,
      put,
    },
  };
}

/* ───── 画面 ───── */

const KEYS = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"];
const PINK = { color: "#f7a9c9" };
function comment(pts: number) {
  if (pts >= 50) return "もう だれにも 止められない！";
  if (pts >= MASTER) return "5\u00a0秒の 名人だ！";
  if (pts >= 20) return `すごい！ 名人まで あと ${nb(MASTER - pts, "点")}`;
  if (pts >= WISH) return "はやい、はやい！";
  return pts >= 5 ? "その ちょうし！" : "ゆっくりでも あそべるよ";
}
/** 読み上げ */
function voice(v: Snap) {
  if (v.ph === "ready") return `${v.up ? "スピードアップ！ " : ""}${GAMES[v.id].say(v.s)} ${GAMES[v.id].how}`;
  if (v.ph === "mark") return v.ok ? `せいかい！ ${v.note}` : `ざんねん。${v.note} ハートは あと ${nb(v.lives, "こ")}`;
  if (v.ph === "pause") return `${WHY[v.why]}［つづける］で、つづきから。`;
  if (v.ph === "over") return `おしまい。${nb(v.score, "点")}。${v.score > v.prev ? "新記録！" : `ベストは ${nb(v.prev, "点")}。`} ${comment(v.score)}`;
  return "";
}
const icon = (id: Id, size: number) => <Pixels rows={GAMES[id].icon} size={size} style={{ color: GAMES[id].tint }} />;

/** ゲームの一覧（開いたときだけ、中を作る。ドット絵が多いので） */
function GameList() {
  const [open, setOpen] = useState(false);
  return (
    <details className="hs-mg-list" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{`ゲームの いちらん（${nb(IDS.length, "こ")}）`}</summary>
      {open && <ul>{IDS.map((id) => <li key={id}><span>{icon(id, 30)}</span><b>{GAMES[id].name}</b><span>{GAMES[id].how}</span><kbd>{GAMES[id].keys}</kbd></li>)}</ul>}
    </details>
  );
}
/** 箱の下：きまり（ハート・はやさ・おまけ）・ゲームの一覧・音。遊んでいるあいだは変わらないので、1 回だけ作る */
const FOOT = (
  <>
    <ul className="hs-mg-rules">
      {([[HEART, "3\u00a0回 ミスで", "おしまい"], [SPRITES.watch, "4\u00a0こごとに", "はやくなる"], [SPRITES.sparkle, "5\u00a0れんぞくで", "+1\u00a0点"]] as const).map(([rows, a, b]) => (
        <li key={a}>
          <Pixels rows={rows} size={28} style={{ color: "#e2453c" }} />
          <span><span className="keep">{a}</span> <span className="keep">{b}</span></span>
        </li>
      ))}
    </ul>
    <GameList />
    <div className="hs-mg-tools"><SoundSwitch /></div>
    <p className="hs-mg-keys">キーボードでも あそべます（スペース・矢印キー・数字キー。Esc で やめる）</p>
  </>
);

export function SecretMicro() {
  const r = useRec();
  const [v, setV] = useState<Snap>(IDLE);
  const [slow, setSlow] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const run = useRef<Run | null>(null);
  /** さいごに押した時刻（指で押したあとの click を、2 回目に数えない）・スワイプの始まり・キーで遊んでいるか */
  const bag = useRef<{ at: number; sw: { id: number; x: number; y: number } | null; key: boolean }>({ at: -1e9, sw: null, key: false });

  useEffect(() => {
    const box = boxRef.current;
    const field = fieldRef.current;
    const bar = barRef.current;
    if (!box || !field || !bar) return;
    const g = createRun(field, bar, setV);
    run.current = g;
    // 止める：ほかのタブ・アプリへ移った・ウィンドウから出た・白紙の演出が始まった・遊ぶ所が半分より多くかくれた
    const onVis = () => document.hidden && g.pause("hidden");
    const onBlur = () => g.pause("hidden");
    const off = on((e) => e.type === "play" && g.pause("show"));
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => g.visible(es[es.length - 1].intersectionRatio >= 0.5), { threshold: [0, 0.5, 0.8] });
    io?.observe(box);
    // キー（遊んでいるあいだだけ。ほかの所を選んでいるときは受けとらない）。ページが動いたり、バンダナの楽器が鳴ったりしないように、ここで止める
    const onKey = (e: KeyboardEvent) => {
      if (!g.live() || e.altKey || e.ctrlKey || e.metaKey) return;
      const a = document.activeElement;
      if (a && a !== document.body && !box.contains(a)) return;
      const act = e.key === " " || e.key === "Spacebar" || e.key === "Enter";
      // ボタンの上のスペース・Enter は、そのボタンにまかせる
      if (act && a?.closest("button")) return;
      const d = KEYS.indexOf(e.key);
      const num = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      if (!act && d < 0 && !num && e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      bag.current.key = true;
      if (e.type === "keyup") {
        if (act) g.put({ k: "up" });
      } else if (e.repeat) return;
      else if (e.key === "Escape") g.quit();
      else if (act) g.put({ k: "down" });
      else if (d >= 0) g.put({ k: "dir", d: d as Dir });
      else g.digit(num);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    const wnd = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") wnd.__muchuMicro = g.dev;
    return () => {
      off();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      if (process.env.NODE_ENV !== "production") delete wnd.__muchuMicro;
      g.destroy();
      run.current = null;
      setV(IDLE);
    };
  }, []);

  // 押した札が消えて、選んでいる所がなくなったら、遊ぶ所へ。キーで遊んでいて おわった・止まったら、ボタンへ
  useEffect(() => {
    if (isLive(v.ph)) {
      if (!document.activeElement || document.activeElement === document.body) fieldRef.current?.focus({ preventScroll: true });
    } else if (v.ph !== "idle" && bag.current.key) goRef.current?.focus({ preventScroll: true });
  }, [v.ph, v.n]);

  const begin = (resume: boolean) => {
    primeAudio();
    const g = run.current;
    if (!g) return;
    if (resume) g.resume();
    else if (!g.start(slow)) return;
    fieldRef.current?.focus({ preventScroll: true });
    const q = boxRef.current?.getBoundingClientRect();
    if (q && (q.top < 60 || q.bottom > window.innerHeight - 60)) boxRef.current?.scrollIntoView({ block: "nearest", behavior: calmNow() ? "auto" : "smooth" });
  };

  /* 指・マウス：押した瞬間に受けとる（札は data-i、向きは data-d、それ以外は「押した」。札でなければ true） */
  const send = (el: Element | null) => {
    const b = el?.closest<HTMLElement>("[data-i], [data-d]");
    if (b?.dataset.d) run.current?.put({ k: "dir", d: Number(b.dataset.d) as Dir });
    else if (b?.dataset.i) run.current?.put({ k: "pick", i: Number(b.dataset.i) });
    else run.current?.put({ k: "down" });
    return !b;
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!run.current?.live() || (e.pointerType === "mouse" && e.button !== 0)) return;
    bag.current = { at: e.timeStamp, key: false, sw: send(e.target as Element) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 古いブラウザ */
    }
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sw = bag.current.sw;
    if (!sw || sw.id !== e.pointerId || !run.current?.swipes()) return;
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    if (Math.hypot(dx, dy) < 24) return;
    bag.current.sw = null;
    run.current.put({ k: "dir", d: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0 });
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    bag.current.at = e.timeStamp;
    run.current?.put({ k: "up" });
    // スマホは、指をはなしたときにしか音の用意ができない
    if (e.type === "pointerup" && !audioReady()) primeAudio();
  };
  /** 読み上げの道具・Enter などからの click（指・マウスで押したあとの click は、もう受けとっている） */
  const click = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (run.current?.live() && e.timeStamp - bag.current.at > 700) send(e.target as Element);
  };

  const g = GAMES[v.id];
  const live = isLive(v.ph);
  const say = v.ph === "mark" && v.note ? v.note : live ? g.say(v.s) : v.ph === "pause" ? "ひと休み" : v.ph === "over" ? "けっか" : "つぎつぎ クリアしよう！";
  const face = shiro(v.ph === "mark" ? v.ok : v.ph === "over" ? v.score >= 5 : null);
  const seg = (
    <div className="hs-mg-seg" role="group" aria-label="はやさ">
      {[false, true].map((x) => (
        <button key={String(x)} type="button" aria-pressed={slow === x} onClick={() => setSlow(x)}>
          <span>{x ? "ゆっくり" : "ふつう"}</span>
          <small>{x ? "時間が 1.6\u00a0倍" : "だんだん はやく"}</small>
        </button>
      ))}
    </div>
  );

  return (
    <section className="hm-sec hs-mg" aria-labelledby="hs-mg-h">
      <div className="hm-wrap">
        <h2 id="hs-mg-h" className="hm-h2 px-title">{"5\u00a0びょう"}<wbr />チャレンジ</h2>
        <p className="hm-lead">
          <span className="keep">小さな ゲームが、</span>
          <span className="keep">つぎつぎに 出てくるよ。</span>
          <span className="keep">{"1\u00a0つ 5\u00a0秒で クリアしよう。"}</span>
        </p>

        <div className="hs-mg-game">
          <div ref={boxRef} className="hs-mg-box" data-no-phrase="">
            <div className="hs-mg-hud">
              <p className="hs-mg-lives">
                {range(LIVES).map((i) => <span key={i} className={i < v.lives ? "is-on" : undefined}><Pixels rows={HEART} size={22} /></span>)}
                <span className="sr-only">{`ハート ${nb(v.lives, "こ")}`}</span>
              </p>
              <p className="hs-mg-score">
                <Pixels rows={face} size={32} style={PINK} />
                <span><b key={v.score}>{v.score}</b>{"\u00a0点"}</span>
              </p>
              <button type="button" className="hs-mg-stop" disabled={!live && v.ph !== "pause"} onClick={() => run.current?.quit()}>やめる</button>
            </div>
            <p className={`hs-mg-say${v.ph === "mark" ? (v.ok ? " is-ok" : " is-ng") : ""}`} style={css({ "--n": wide(say) })}>{say}</p>
            <div className="hs-mg-bar" aria-hidden="true"><span ref={barRef} /></div>
            <div
              ref={fieldRef}
              className={`hs-mg-field is-${v.ph}${live ? " is-live" : ""}`}
              tabIndex={live ? 0 : -1}
              role="group"
              aria-label="遊ぶ所"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onClick={click}
              onContextMenu={(e) => live && e.preventDefault()}
            >
              {(v.ph === "play" || v.ph === "mark") && (
                <div key={v.n} className={`hs-mg-g is-${v.id}`}>
                  {g.view(v.s, { on: v.on, mark: v.ph === "mark" ? v.ok : null })}
                  {!v.on && <p className="hs-mg-look">よく 見てね</p>}
                </div>
              )}
              {v.ph === "mark" && (
                <div className={`hs-mg-mark is-${v.ok ? "ok" : "ng"}`} style={css({ "--c": HUES[Math.max(0, v.streak - 1) % 8].hex })}>
                  <i aria-hidden="true" />
                  {v.ok && v.note && <p>{v.note}</p>}
                </div>
              )}
              {v.ph === "ready" && (
                <div key={v.n} className="hs-mg-next">
                  <p className={v.up ? "hs-mg-no is-up" : "hs-mg-no"}>{v.up ? "スピードアップ！" : `${nb(v.done + 1, "こめ")}${v.slow ? "・ゆっくり" : v.lv ? `・はやさ\u00a0${v.lv + 1}` : ""}`}</p>
                  <span className="hs-mg-icon">{icon(v.id, 64)}</span>
                  <p className="hs-mg-big-say" style={css({ "--n": wide(say) })}>{say}</p>
                  <p className="hs-mg-how"><span>{g.how}</span><kbd>{g.keys}</kbd></p>
                </div>
              )}
              {v.ph === "idle" && (
                <div className="hs-mg-card">
                  <p className="hs-mg-icons" aria-hidden="true">{IDS.map((id) => <span key={id}>{icon(id, 26)}</span>)}</p>
                  <button type="button" className="hm-btn hm-btn--main hs-mg-go" onClick={() => begin(false)}><span aria-hidden="true">▶</span>はじめる</button>
                  {seg}
                  <p className="hs-mg-rec">{r.plays > 0 ? `ベスト ${nb(r.best, "点")}` : `ゲームは ${nb(IDS.length, "こ")}。なにが 出るかな？`}</p>
                </div>
              )}
              {v.ph === "pause" && (
                <div className="hs-mg-card">
                  <p className="hs-mg-why">{WHY[v.why]}</p>
                  <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-mg-go" onClick={() => begin(true)}><span aria-hidden="true">▶</span>つづける</button>
                </div>
              )}
              {v.ph === "over" && (
                <div className="hs-mg-card is-over">
                  <div className="hs-mg-talk"><Pixels rows={face} size={58} style={PINK} /><p>{comment(v.score)}</p></div>
                  <p className="hs-mg-total"><b>{v.score}</b>{"\u00a0点"}</p>
                  <p className="hs-mg-tags">
                    {v.score > v.prev ? <span className="is-gold">{v.prev > 0 ? "新記録！" : "はじめての 記録！"}</span> : <span>{`ベスト ${nb(v.prev, "点")}`}</span>}
                    <span>{`クリア ${nb(v.won, "こ")}`}</span>
                    {(v.slow || v.lv > 0) && <span>{v.slow ? "ゆっくり" : `はやさ\u00a0${v.lv + 1}`}</span>}
                  </p>
                  <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-mg-go" aria-disabled={!v.armed} onClick={() => v.armed && begin(false)}>もう一回</button>
                  {seg}
                </div>
              )}
            </div>
          </div>

          {FOOT}
        </div>
        <p className="sr-only" aria-live="assertive">{voice(v)}</p>
      </div>
    </section>
  );
}
