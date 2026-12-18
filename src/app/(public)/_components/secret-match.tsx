"use client";

/*
 * ドット絵あわせ（ひみつのホーム）。うらがえしのカードを 2 まいずつめくって、同じドット絵をそろえる遊び。
 * 2026-11-30 ユーザー「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」→「4 周目も足す」で足した。
 * - むずかしさは 3 つ：かんたん（6 組＝12 まい）・ふつう（8 組＝16 まい）・むずかしい（10 組＝20 まい。色ちがいのバンダナが 2 組まざる）
 * - カードのうらは、みんな同じ白いバンダナ（「同じ白から」）。おもては、色のマスにドット絵。1 回の中では、組ごとに色（＝音）がちがう
 * - 押すとめくれる。2 まいがちがったら、約 0.8 秒でうらにもどる（もどるまで押せない）。同じなら表のまま、きらっと光って、
 *   その組の色の音（8 色＝ドレミファソラシド。［音を出す］がオンのとき）。続けてそろえると「2 れんぞく！」
 * - めくった回数（2 まいで 1 回）と時間（はじめの 1 まいをめくってから）を数える。ぜんぶそろうと、カードが波のようにはねて、ファンファーレ
 * - いちばんよい記録（回数が少ない方。同じ回数なら時間が短い方）を、むずかしさごとに、その端末だけに残す
 *   （localStorage の muchu-match。残せないブラウザでも遊べる。記録が残らないだけ）。はじめてクリアすると、ひみつ「ドット絵あわせ」
 * - カードは、はじめの 1 まいを押したときに、まぜてくばる。それまでは、どこに何があるかは決まっていない（画面の文字にも出ない）
 * - キーボード：Tab で選んで Enter・スペースでめくる。矢印キーでも、となりのカードへ動ける。動きを減らす設定では、めくる動きを出さない
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { DYES } from "./secret-paint-engine";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-match.css";

type Level = "easy" | "normal" | "hard";
const LEVELS: Record<Level, { name: string; pairs: number }> = {
  easy: { name: "かんたん", pairs: 6 },
  normal: { name: "ふつう", pairs: 8 },
  hard: { name: "むずかしい", pairs: 10 },
};
const LEVEL_IDS: readonly Level[] = ["easy", "normal", "hard"];

/** カードのおもて。id が同じ 2 まいで 1 組。c は色（0〜7。そろったときの音も、この色の音）。w は絵の幅（カードの幅の何割か。横長の絵は大きめ） */
type Face = { id: string; sprite: SpriteName; name: string; c: number; w: number; dye?: boolean };

/** ドット絵（色は 8 色に分けてある。1 回の中では、同じ色から 1 つだけ選ぶ） */
const ITEMS: readonly Face[] = [
  { id: "crown", sprite: "crown", name: "王冠", c: 0, w: 0.66 },
  { id: "sneaker", sprite: "sneaker", name: "スニーカー", c: 1, w: 0.72 },
  { id: "skate", sprite: "skate", name: "スケボー", c: 1, w: 0.8 },
  { id: "camera", sprite: "camera", name: "カメラ", c: 2, w: 0.68 },
  { id: "note", sprite: "note", name: "音符", c: 3, w: 0.42 },
  { id: "guitar", sprite: "guitar", name: "ギター", c: 4, w: 0.58 },
  { id: "cube", sprite: "cube", name: "ブロック", c: 4, w: 0.54 },
  { id: "paint", sprite: "paint", name: "絵の具", c: 5, w: 0.66 },
  { id: "ball", sprite: "ball", name: "ボール", c: 5, w: 0.56 },
  { id: "trophy", sprite: "trophy", name: "トロフィー", c: 6, w: 0.58 },
  { id: "sparkle", sprite: "sparkle", name: "きらきら", c: 6, w: 0.52 },
  { id: "controller", sprite: "controller", name: "ゲーム機", c: 7, w: 0.72 },
];
/** むずかしいだけ：色ちがいのバンダナ（白いバンダナが、それぞれの色に） */
const BANDANA_NAMES = ["赤いバンダナ", "オレンジのバンダナ", "黄色いバンダナ", "緑のバンダナ", "水色のバンダナ", "青いバンダナ", "紫のバンダナ", "ピンクのバンダナ"];
const bandanaFace = (c: number): Face => ({ id: `bandana${c}`, sprite: "bandana", name: BANDANA_NAMES[c], c, w: 0.64, dye: true });

/** めくる動きの長さ（CSS の hs-mt-flip と同じ） */
const FLIP_MS = 240;
/** そろった 2 まいを光らせるまで（2 まい目がめくれ終わってから） */
const MATCH_MS = 300;
/** ちがった 2 まいを、うらにもどすまで（2 まい目を押してから） */
const MISS_MS = 850;

/* ───── その端末だけの記録（localStorage の muchu-match。{ easy: { moves, secs }, … }） ───── */

const BEST_KEY = "muchu-match";
type Rec = { moves: number; secs: number };
type Best = Partial<Record<Level, Rec>>;
const NO_BEST: Best = {};
let bestNow: Best | null = null;
const bestSubs = new Set<() => void>();

const isRec = (v: unknown): v is Rec => {
  const r = v as Partial<Rec> | null;
  return !!r && typeof r === "object" && Number.isInteger(r.moves) && Number(r.moves) > 0 && Number.isInteger(r.secs) && Number(r.secs) >= 0;
};

function readBest(): Best {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return NO_BEST;
    const out: Best = {};
    for (const l of LEVEL_IDS) {
      const r = (v as Record<string, unknown>)[l];
      if (isRec(r)) out[l] = { moves: r.moves, secs: r.secs };
    }
    return out;
  } catch {
    return NO_BEST;
  }
}

function getBest(): Best {
  if (bestNow === null) bestNow = readBest();
  return bestNow;
}

function saveBest(next: Best) {
  bestNow = next;
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of bestSubs) f();
}

function subscribeBest(f: () => void) {
  bestSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === BEST_KEY) {
      bestNow = readBest();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    bestSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useBest = () => useSyncExternalStore(subscribeBest, getBest, () => NO_BEST);

/* ───── 押したとき・タイマーの中だけで呼ぶ道具（乱数・時刻・画面の設定） ───── */

const randInt = (n: number) => Math.floor(Math.random() * n);
/** まぜる（Fisher–Yates。元の並びは変えない） */
function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const now = () => performance.now();
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** くばる：色をまぜて組の数だけ選び、色ごとに絵を 1 つ選ぶ（むずかしいは、色ちがいのバンダナを 2 組足す）→ 2 まいずつにして、まぜる */
function deal(level: Level): Face[] {
  const { pairs } = LEVELS[level];
  const picks = shuffle([0, 1, 2, 3, 4, 5, 6, 7])
    .slice(0, Math.min(8, pairs))
    .map((c) => {
      const same = ITEMS.filter((x) => x.c === c);
      return same[randInt(same.length)];
    });
  if (pairs > 8) for (const c of shuffle([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, pairs - 8)) picks.push(bandanaFace(c));
  return shuffle([...picks, ...picks]);
}

/* ───── 遊びの中身 ───── */

/** down うら・up 表（相手をさがしているところ）・back うらにもどっているところ・done そろった */
type Side = "down" | "up" | "back" | "done";
type Clear = { moves: number; secs: number; prev?: Rec; better: boolean; perfect: boolean };
type Game = {
  level: Level;
  /** くばり直すたびに増やす（前の回のタイマーが、新しい回のカードを動かさないように） */
  round: number;
  /** カードのおもて（はじめの 1 まいを押すまでは null＝くばっていない） */
  deck: readonly Face[] | null;
  st: readonly Side[];
  /** 表にしている、そろっていないカード（0〜2 まい） */
  open: readonly number[];
  moves: number;
  pairs: number;
  /** 続けてそろえた数 */
  combo: number;
  /** 2 まいめくったあと、そろったかを見せ終わるまで押せない */
  lock: boolean;
  /** さいごにそろえた 2 まい（きらっと光らせる） */
  last: readonly number[];
  /** そろえるたびに増やす（光る動きを、始めからにする） */
  flash: number;
  clear: Clear | null;
};

const fresh = (level: Level, round: number): Game => ({
  level,
  round,
  deck: null,
  st: Array<Side>(LEVELS[level].pairs * 2).fill("down"),
  open: [],
  moves: 0,
  pairs: 0,
  combo: 0,
  lock: false,
  last: [],
  flash: 0,
  clear: null,
});

/** 秒を「42 秒」「2 分 5 秒」の文に */
const timeText = (s: number) => (s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`);

/** 時間（数を大きく） */
function Time({ s }: { s: number }) {
  if (s < 60)
    return (
      <>
        <b>{s}</b> 秒
      </>
    );
  return (
    <>
      <b>{Math.floor(s / 60)}</b> 分 <b>{s % 60}</b> 秒
    </>
  );
}

export function SecretMatch() {
  const best = useBest();
  const [g, setG] = useState<Game>(() => fresh("easy", 0));
  /** 時間（秒）。はじめの 1 まいをめくったときから数える */
  const [secs, setSecs] = useState(0);
  const [said, setSaid] = useState("");
  /** タイマーと時計（押したときと、タイマーの中だけで使う） */
  const bag = useRef<{ timers: number[]; tick: number; t0: number }>({ timers: [], tick: 0, t0: -1 });
  const boardRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const b = bag.current;
    return () => {
      for (const t of b.timers) window.clearTimeout(t);
      window.clearInterval(b.tick);
    };
  }, []);

  const later = (ms: number, f: () => void) => {
    bag.current.timers.push(window.setTimeout(f, ms));
  };

  const stopClock = () => {
    window.clearInterval(bag.current.tick);
    bag.current.tick = 0;
  };

  /** はじめから（むずかしさを変えたときも）。キーボードで押したときは、はじめのカードを選んでおく */
  const reset = (level: Level, byKey = false) => {
    const b = bag.current;
    for (const t of b.timers) window.clearTimeout(t);
    b.timers = [];
    stopClock();
    b.t0 = -1;
    setSecs(0);
    setG((cur) => fresh(level, cur.round + 1));
    setSaid(`${LEVELS[level].name}。カード ${LEVELS[level].pairs * 2} まいで、はじめから`);
    if (byKey) later(30, () => boardRef.current?.querySelector<HTMLButtonElement>("button[data-k]")?.focus());
  };

  /** ぜんぶそろった（タイマーの中から呼ぶ。記録・ひみつ・音・知らせ） */
  const win = (level: Level, moves: number, total: number, time: number, sound: boolean, still: boolean, byKey: boolean, round: number) => {
    const all = getBest();
    const prev = all[level];
    const better = !prev || moves < prev.moves || (moves === prev.moves && time < prev.secs);
    const perfect = moves === total;
    setG((cur) => (cur.round !== round ? cur : { ...cur, clear: { moves, secs: time, prev, better, perfect } }));
    if (better) saveBest({ ...all, [level]: { moves, secs: time } });
    unlock("match");
    track("match");
    if (sound) {
      // ドミソド → 高いドの和音（鐘）。新記録なら、さらに上で 2 つ
      [0, 4, 7, 12].forEach((x, k) => playNote({ n: x, kind: "box", v: 0.42 }, undefined, undefined, 0.28 + k * 0.11));
      [12, 16, 19].forEach((x) => playNote({ n: x, kind: "bell", v: 0.3 }, undefined, undefined, 0.78));
      if (better && prev) [19, 24].forEach((x, k) => playNote({ n: x, kind: "chip", v: 0.22 }, undefined, undefined, 1.1 + k * 0.1));
    }
    setSaid(
      `クリア！ ${moves} 回・${timeText(time)}。${perfect ? "パーフェクト！ 1 回もまちがえませんでした。" : ""}${
        !prev ? "はじめてのクリアです。" : better ? "新記録です！" : `ベストは ${prev.moves} 回・${timeText(prev.secs)}。`
      }`,
    );
    // 結果が画面の外なら、見える所へ（カードの波を少し見てから）。キーボードで遊んでいたら［もう一度］を選んでおく
    later(still ? 50 : 900, () => {
      resultRef.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
      if (byKey) againRef.current?.focus({ preventScroll: true });
    });
  };

  const flip = (i: number, byKey: boolean) => {
    if (g.lock || g.clear || g.st[i] !== "down") return;
    primeAudio();
    const sound = getSaved().sound;
    const still = reducedMotion();
    // はじめの 1 まいで、まぜてくばる
    const deck = g.deck ?? deal(g.level);
    const b = bag.current;
    if (b.t0 < 0) {
      b.t0 = now();
      setSecs(0);
      stopClock();
      // 時計の表示は、この章が画面に見えているときだけ書きかえる（外にあるときに、カードごと描き直し続けない。v0.35.0 の見直し）
      b.tick = window.setInterval(() => {
        if (document.visibilityState === "hidden") return;
        const sec = document.getElementById("hs-mt-h")?.closest("section")?.getBoundingClientRect();
        if (sec && (sec.bottom < 0 || sec.top > window.innerHeight)) return;
        setSecs(Math.floor((now() - b.t0) / 1000));
      }, 250);
    }
    const face = deck[i];
    const st = g.st.map((x, k) => (k === i ? "up" : x));
    if (sound) playNote({ n: g.open.length ? 12 : 7, kind: "pop", v: 0.3 });

    // 1 まい目
    if (g.open.length === 0) {
      setG({ ...g, deck, st, open: [i] });
      setSaid(`カード ${i + 1}：${face.name}`);
      return;
    }

    // 2 まい目
    const a = g.open[0];
    const moves = g.moves + 1;
    const round = g.round;
    const total = deck.length / 2;
    if (deck[a].id !== face.id) {
      setG({ ...g, deck, st, open: [a, i], moves, combo: 0, lock: true });
      setSaid(`カード ${i + 1}：${face.name}。ちがったので、うらにもどします`);
      later(MISS_MS, () => {
        setG((cur) => (cur.round !== round ? cur : { ...cur, st: cur.st.map((x, k) => (k === a || k === i ? (still ? "down" : "back") : x)), open: [], lock: !still }));
        if (!still) later(FLIP_MS + 20, () => setG((cur) => (cur.round !== round ? cur : { ...cur, st: cur.st.map((x) => (x === "back" ? "down" : x)), lock: false })));
      });
      return;
    }

    // そろった（めくり終わってから、光って音）
    const pairs = g.pairs + 1;
    const combo = g.combo + 1;
    const done = pairs === total;
    // さいごの 1 まいを押したところで、時計を止める
    const time = done ? Math.max(1, Math.floor((now() - b.t0) / 1000)) : 0;
    if (done) {
      stopClock();
      setSecs(time);
    }
    setG({ ...g, deck, st, open: [a, i], moves, lock: true });
    later(still ? 0 : MATCH_MS, () => {
      setG((cur) =>
        cur.round !== round ? cur : { ...cur, st: cur.st.map((x, k) => (k === a || k === i ? "done" : x)), open: [], lock: false, pairs, combo, last: [a, i], flash: cur.flash + 1 },
      );
      if (sound) {
        const n = SCALE[face.c];
        playNote({ n, kind: "bell", v: 0.46 });
        playNote({ n: n + 7, kind: "box", v: 0.24 }, undefined, undefined, 0.09);
        if (combo >= 2) playNote({ n: n + 12, kind: "chip", v: 0.18 }, undefined, undefined, 0.18);
      }
      if (done) win(g.level, moves, total, time, sound, still, byKey, round);
      else setSaid(`カード ${i + 1}：${face.name}。そろった！ ${pairs} / ${total} 組${combo >= 2 ? `。${combo} れんぞく！` : ""}`);
    });
  };

  /** 矢印キーで、となりのカードへ（Home・End で、はじめ・さいごへ） */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const board = boardRef.current;
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-k]");
    if (!board || !btn) return;
    const n = g.st.length;
    const k = Number(btn.dataset.k);
    // 横に並んでいる数（画面の幅で変わるので、そのときの並びを見る）
    const cols = Math.max(1, getComputedStyle(board).gridTemplateColumns.split(" ").filter(Boolean).length);
    const to =
      e.key === "ArrowLeft"
        ? k - 1
        : e.key === "ArrowRight"
          ? k + 1
          : e.key === "ArrowUp"
            ? k - cols
            : e.key === "ArrowDown"
              ? k + cols
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? n - 1
                  : -1;
    if (to < 0 || to >= n || to === k) return;
    e.preventDefault();
    board.querySelector<HTMLButtonElement>(`button[data-k="${to}"]`)?.focus();
  };

  const info = LEVELS[g.level];
  const total = info.pairs;
  const rec = best[g.level];
  const started = g.deck !== null;
  const c = g.clear;
  const next: Level | null = g.level === "easy" ? "normal" : g.level === "normal" ? "hard" : null;

  return (
    <section className="hm-sec hs-mt" aria-labelledby="hs-mt-h">
      <div className="hm-wrap">
        <h2 id="hs-mt-h" className="hm-h2 px-title">
          ドット絵
          <wbr />
          あわせ
        </h2>
        <p className="hm-lead">
          <span className="keep">カードをめくって、</span>
          <span className="keep">同じドット絵を</span>{" "}
          <span className="keep">2 まいそろえよう。</span>
        </p>

        <div className="hs-mt-levels" role="group" aria-label="むずかしさ">
          {LEVEL_IDS.map((l) => (
            <button key={l} type="button" className="hs-mt-lv" aria-pressed={g.level === l} onClick={(e) => g.level !== l && reset(l, e.detail === 0)}>
              <span className="hs-mt-lv-t">{LEVELS[l].name}</span>
              <span className="hs-mt-lv-s">{LEVELS[l].pairs * 2} まい</span>
              {best[l] && (
                <span className="hs-mt-lv-ok">
                  <Sprite name="crown" size={26} />
                  <span className="sr-only">（クリアした）</span>
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="hs-mt-mat">
          <div className="hs-mt-stat">
            <p>
              <span className="hs-mt-k">めくった回数</span>
              <span className="hs-mt-v">
                <b>{g.moves}</b> 回
              </span>
            </p>
            <p>
              <span className="hs-mt-k">時間</span>
              <span className="hs-mt-v">
                <Time s={secs} />
              </span>
            </p>
            <p>
              <span className="hs-mt-k">そろった</span>
              <span className="hs-mt-v">
                <b>{g.pairs}</b> / {total} 組
              </span>
            </p>
          </div>
          <p className="hs-mt-best">
            <span className="hs-mt-best-k">{info.name}のベスト</span>
            {rec ? (
              <span>
                <b>{rec.moves}</b> 回・{timeText(rec.secs)}
              </span>
            ) : (
              <span>未クリア</span>
            )}
          </p>

          <div className="hs-mt-play">
            {g.combo >= 2 && g.last.length > 0 && !c && (
              <span key={g.flash} className="hs-mt-combo" aria-hidden="true">
                {g.combo} れんぞく！
              </span>
            )}
            <div ref={boardRef} className={`hs-mt-board is-${g.level}${c ? " is-clear" : ""}`} role="group" aria-label={`カード ${total * 2} まい`} onKeyDown={onKey}>
              {g.st.map((s, i) => {
                const face = s !== "down" && g.deck ? g.deck[i] : null;
                const label = face && s !== "back" ? `カード ${i + 1}：${face.name}${s === "done" ? "（そろった）" : ""}` : `カード ${i + 1}（うら）`;
                return (
                  <button
                    key={`${g.round}-${i}`}
                    type="button"
                    data-k={i}
                    className={`hs-mt-card is-${s}`}
                    style={{ "--i": i, ...(face ? { "--c": DYES[face.c] } : null) } as CSSProperties}
                    aria-label={label}
                    aria-disabled={s !== "down" || undefined}
                    onClick={(e) => flip(i, e.detail === 0)}
                  >
                    <span className="hs-mt-in" aria-hidden="true">
                      <span className="hs-mt-back">
                        <Sprite name="bandana" size={40} />
                      </span>
                      {face && (
                        <span className={face.dye ? "hs-mt-face is-dye" : "hs-mt-face"} style={{ "--w": face.w } as CSSProperties}>
                          <Sprite name={face.sprite} size={48} style={face.dye ? { color: DYES[face.c] } : undefined} />
                        </span>
                      )}
                    </span>
                    {s === "done" && g.last.includes(i) && (
                      <span key={g.flash} className="hs-mt-spark" aria-hidden="true">
                        <Sprite name="sparkle" size={27} />
                        <Sprite name="sparkle" size={18} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {c && (
          <div ref={resultRef} className={c.perfect ? "hs-mt-clear is-perfect" : "hs-mt-clear"}>
            <Sprite name="trophy" size={70} className="hs-mt-clear-i" />
            <div className="hs-mt-clear-b">
              <p className="hs-mt-clear-t">クリア！</p>
              <p className="hs-mt-clear-n">
                <b>{c.moves}</b> 回・<Time s={c.secs} />
              </p>
              <p className="hs-mt-clear-tags">
                {c.perfect && <span className="hs-mt-tag is-rainbow">パーフェクト！</span>}
                {!c.prev ? (
                  <span className="hs-mt-tag">はじめてのクリア！</span>
                ) : c.better ? (
                  <>
                    <span className="hs-mt-tag">新記録！</span>
                    <span className="hs-mt-was">
                      これまでのベスト：{c.prev.moves} 回・{timeText(c.prev.secs)}
                    </span>
                  </>
                ) : (
                  <span className="hs-mt-was">
                    ベスト：{c.prev.moves} 回・{timeText(c.prev.secs)}
                  </span>
                )}
              </p>
            </div>
            <div className="hs-mt-clear-bar">
              <button ref={againRef} type="button" className="hm-btn hm-btn--main" onClick={(e) => reset(g.level, e.detail === 0)}>
                もう一度
              </button>
              {next && (
                <button type="button" className="hm-btn" onClick={(e) => reset(next, e.detail === 0)}>
                  つぎは「{LEVELS[next].name}」
                </button>
              )}
            </div>
          </div>
        )}

        <div className="hs-mt-bar">
          {started && !c && (
            <button type="button" className="hm-btn" onClick={(e) => reset(g.level, e.detail === 0)}>
              最初から
            </button>
          )}
          <SoundSwitch />
        </div>
        <p className="hs-mt-keys">キーボードでも遊べます（矢印キーで選んで、Enter でめくる）</p>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
