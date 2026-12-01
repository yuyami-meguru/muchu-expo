"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Pixels, Sprite, type SpriteName } from "@/components/pixel/sprites";
import { BELL, CANDLE, COOKIE, MITTEN, MUG, ORNAMENT, ORN_SPOTS, PRESENT, SNOWFLAKE, SNOWMAN, SOCK, STAR, TREE, TREE_H, TREE_W } from "./secret-advent-art";
import { useDay } from "./secret-mission";
import { emit, getSaved, primeAudio, track } from "./secret-store";
import { makeBus, playNote, type Bus } from "./secret-sound";
import { SoundSwitch } from "./secret-theater";
import "../secret-advent.css";

/*
 * 12 月のまど（v0.38.0。2026-12-01 ユーザー「8 周目も足す」）。
 * 12 月 1 日から 25 日まで、毎日 1 つずつ開くまど（アドベントカレンダー）。開けると、中のおくりもの（ドット絵とひとこと）が出て、
 * ツリーにかざりが 1 つ光る。25 こ全部で、ツリーのてっぺんの星が光る。開けそびれた日のまどは、あとからでも開けられる。
 * - 出すのは 12 月のあいだだけ（日本時間。secret-home.tsx がサーバーの時刻で決める）。開けられる日は、その端末の日づけで決める（きょうのおねがいと同じ）
 * - 開けた記録は、その端末の localStorage（muchu-advent）。年ごと（次の 12 月は、また 1 から）
 * - ひみつ（ノート）は増やさない（12 月にしか開けられないので、ほかの月に来た人が全部そろえられなくなる）
 */

type Rows = readonly string[];
type Gift = { icon: SpriteName | Rows; name: string; text: string[] };

/** おくりもの（1 日〜25 日）。text は折り返してよい所で区切ってある。数と単位のあいだは   */
const GIFTS: Gift[] = [
  { icon: MITTEN, name: "てぶくろ", text: ["きょうから 12 月。", "まどを 1 日 1 つずつ、", "開けていこう。"] },
  { icon: "bandana", name: "白いバンダナ", text: ["白は、", "なんにでもなれる色。", "冬の雪みたいに。"] },
  { icon: MUG, name: "ココア", text: ["寒い日は、", "あったかいのみもので", "ひとやすみ。"] },
  { icon: "camera", name: "カメラ", text: ["あの日の写真を、", "もう一度", "見かえしてみよう。"] },
  { icon: SNOWFLAKE, name: "雪のけっしょう", text: ["雪のけっしょうは、", "1 つとして同じ形が", "ないそうです。", "夢中の形も、きっと。"] },
  { icon: "note", name: "音符", text: ["音を 1 つずつつなげると、", "曲になる。", "毎日も、きっと同じ。"] },
  { icon: SOCK, name: "くつした", text: ["くつしたをかざって、", "まってみる。", "なにが入るかな。"] },
  { icon: "guitar", name: "ギター", text: ["ひく人も、", "聞く人も、", "みんな夢中。"] },
  { icon: COOKIE, name: "クッキー", text: ["やいているにおいで、", "みんなが", "集まってくる。"] },
  { icon: "paint", name: "絵の具", text: ["色と色をまぜると、", "新しい色。", "人と人も、きっと同じ。"] },
  { icon: CANDLE, name: "ろうそく", text: ["小さな明かり 1 つでも、", "まわりは", "あたたかい。"] },
  { icon: "controller", name: "ゲーム", text: ["ゲームも勉強も、", "夢中になれたら、", "それがいちばん。"] },
  { icon: BELL, name: "すず", text: ["すずの音が聞こえたら、", "冬休みは", "もうすぐ。"] },
  { icon: "sneaker", name: "スニーカー", text: ["寒くても、", "スニーカーで", "走りだそう。"] },
  { icon: ORNAMENT, name: "かざり玉", text: ["まどを 1 つ開けるたびに、", "ツリーが", "にぎやかに。"] },
  { icon: "skate", name: "スケートボード", text: ["ころんでも、", "また立ちあがれば", "いい。"] },
  { icon: STAR, name: "星", text: ["星にねがいを。", "きょうのおねがいも、", "わすれずに。"] },
  { icon: "cube", name: "キューブ", text: ["1 面ずつそろえていけば、", "いつか", "ぜんぶそろう。"] },
  { icon: SNOWMAN, name: "雪だるま", text: ["雪だるまは、", "だれかと作ると、", "もっと大きくなる。"] },
  { icon: "trophy", name: "トロフィー", text: ["さいごまで", "やりきった", "あなたに。"] },
  { icon: "ball", name: "ボール", text: ["なげたら、", "だれかが", "うけとってくれる。"] },
  { icon: "sparkle", name: "キラキラ", text: ["キラキラは、", "夢中な人の目の中にも", "あります。"] },
  { icon: "crown", name: "王冠", text: ["がんばった 1 年の、", "ごほうびに。"] },
  { icon: PRESENT, name: "プレゼント", text: ["あしたはクリスマス。", "中身は、", "開けるまでひみつ。"] },
  { icon: "tree", name: "ツリー", text: ["メリークリスマス！", "12 月のまど、", "さいごの 1 つです。", "ここまで開けてくれて、", "ありがとう。"] },
];
const DAYS = GIFTS.length;

/** 8 色（ドレミファソラシド）。その日のかざり玉の色 */
const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const colorOf = (d: number) => COLORS[(d - 1) % COLORS.length];

/** まどの並び（本物のアドベントカレンダーのように、数字はばらばら。まん中が 25 日） */
const GRID = [7, 19, 3, 24, 12, 15, 1, 22, 9, 17, 21, 5, 25, 11, 2, 13, 8, 18, 4, 23, 10, 20, 14, 6, 16];
/** まどの色（白い字が読めるこい色。25 日だけ金色） */
const DOOR = ["#b8322b", "#2f7d4f", "#2e4aa8", "#6a55d6"];

/** その日のかざり玉の場所（ORN_SPOTS の番号）。7 とびで並べて、色がまざるように。25 日はいちばん上 */
const spotOf = (d: number) => (d * 7) % DAYS;
const DAY_AT_SPOT: number[] = Array.from({ length: DAYS }, (_, i) => GIFTS.findIndex((_, k) => spotOf(k + 1) === i) + 1);

/* ───── 開けた記録（localStorage。年ごと） ───── */

const KEY = "muchu-advent";
type Rec = { v: 1; y: number; open: Record<string, number> };
const EMPTY_REC: Rec = { v: 1, y: 0, open: {} };
const NONE: Record<string, number> = {};
let rec: Rec = EMPTY_REC;
let loaded = false;
const subs = new Set<() => void>();

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY_REC;
    const v = JSON.parse(raw) as Partial<Rec>;
    if (!v || typeof v !== "object" || !Number.isInteger(v.y) || !v.open || typeof v.open !== "object") return EMPTY_REC;
    const open: Record<string, number> = {};
    for (const [k, t] of Object.entries(v.open)) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= DAYS && Number.isFinite(t)) open[String(n)] = Number(t);
    }
    return { v: 1, y: Number(v.y), open };
  } catch {
    return EMPTY_REC;
  }
}
function getRec() {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    rec = load();
  }
  return rec;
}
function setRec(r: Rec) {
  rec = r;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは開いたまま */
  }
  for (const f of subs) f();
}
function subscribeRec(f: () => void) {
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
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => EMPTY_REC);
/** 開けた時刻（押したときに呼ぶ） */
const stamp = () => Date.now();

/**
 * その年の 12 月の何日か（端末の日づけ YYYY-MM-DD から）。12 月より前は 0（どれも開けられない）、次の年は 32（どれでも開けられる）
 * （サーバーは日本時間で 12 月と決めたが、端末の時計が少しずれていても、こわれないように）
 */
function dayNum(day: string, year: number) {
  const [y, m, d] = day.split("-").map(Number);
  if (y < year || (y === year && m < 12)) return 0;
  if (y > year) return 32;
  return d;
}

/* ───── 音（「音を出す」にした人だけ） ───── */

/** まどを開けた音（鐘のアルペジオ。25 日は、オルゴールの音を重ねる） */
function chime(big: boolean) {
  if (!getSaved().sound) return;
  [12, 16, 19, 24].forEach((n, k) => playNote({ n, kind: "bell", v: 0.3 }, undefined, undefined, k * 0.09));
  if (big) [19, 24, 28, 31].forEach((n, k) => playNote({ n, kind: "box", v: 0.28 }, undefined, undefined, 0.5 + k * 0.12));
}

/** ジングルベル（作曲 1857 年。古い曲で、だれでも使える）のサビ。[高さ（ド＝0）, 拍] */
const JA: [number, number][] = [[4, 1], [4, 1], [4, 2], [4, 1], [4, 1], [4, 2], [4, 1], [7, 1], [0, 1.5], [2, 0.5], [4, 4]];
const JB: [number, number][] = [[5, 1], [5, 1], [5, 1.5], [5, 0.5], [5, 1], [4, 1], [4, 1], [4, 0.5], [4, 0.5], [4, 1], [2, 1], [2, 1], [4, 1], [2, 2], [7, 2]];
const JC: [number, number][] = [[5, 1], [5, 1], [5, 1], [5, 1], [5, 1], [4, 1], [4, 1], [4, 0.5], [4, 0.5], [7, 1], [7, 1], [5, 1], [2, 1], [0, 4]];

let melody: Bus | null = null;
/** ツリーを押したときの曲（星が光っていれば、サビをさいごまで。それまでは、はじめの 4 小節） */
function jingle(full: boolean) {
  melody?.stop();
  melody = null;
  if (!getSaved().sound) return;
  const bus = makeBus();
  melody = bus;
  const spb = 60 / 184;
  let t = 0;
  for (const [n, b] of full ? [...JA, ...JB, ...JA, ...JC] : JA) {
    playNote({ n: n + 12, kind: "box", v: 0.34 }, undefined, bus, t);
    t += b * spb;
  }
}

/* ───── 画面 ───── */

function GiftIcon({ d, size }: { d: number; size: number }) {
  const g = GIFTS[d - 1];
  if (typeof g.icon === "string") return <Sprite name={g.icon as SpriteName} size={size} style={g.icon === "bandana" ? { color: colorOf(d) } : undefined} />;
  return <Pixels rows={g.icon} size={size} />;
}

export function SecretAdvent({ year }: { year: number }) {
  const day = useDay();
  return (
    <section className="hm-sec hs-ad" aria-labelledby="hs-ad-h">
      <div className="hm-wrap">
        <h2 id="hs-ad-h" className="hm-h2 px-title">
          12&nbsp;月のまど
        </h2>
        <p className="hm-lead">
          <span className="keep">{"12 月 1 日から 25 日まで、"}</span>
          <span className="keep">{"毎日 1 つずつ開くまど。"}</span>{" "}
          <span className="keep">開けると、</span>
          <span className="keep">ツリーにかざりがふえます。</span>
        </p>
        {/* 開けられる日は、その端末の日づけで決める（サーバーで描くときは、場所だけ取っておく） */}
        {day ? <Advent year={year} today={dayNum(day, year)} /> : <div className="hs-ad-wait" aria-hidden="true" />}
      </div>
    </section>
  );
}

type View = { d: number; fresh: boolean; locked: boolean };

function Advent({ year, today }: { year: number; today: number }) {
  const r = useRec();
  const open = r.y === year ? r.open : NONE;
  const n = Object.keys(open).length;
  const all = n >= DAYS;
  const [view, setView] = useState<View | null>(null);
  const [shine, setShine] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);

  // 曲のとちゅうで、ほかのページへ行ったとき
  useEffect(() => () => melody?.stop(), []);

  // 何も選んでいなければ、きょう開けたまどのおくりものを出しておく
  const shown: View | null = view ?? (today >= 1 && today <= DAYS && open[String(today)] ? { d: today, fresh: false, locked: false } : null);

  const reveal = () => {
    const el = cardRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.requestAnimationFrame(() => el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }));
  };

  const press = (d: number) => {
    if (d > today) {
      setView({ d, fresh: false, locked: true });
      reveal();
      return;
    }
    primeAudio();
    const first = !open[String(d)];
    if (first) {
      const next = { ...open, [String(d)]: stamp() };
      setRec({ v: 1, y: year, open: next });
      track("advent");
      if (Object.keys(next).length === DAYS) {
        emit({ type: "toast", title: "12 月のまど、ぜんぶ開きました！", sub: "ツリーのてっぺんの星が光りました。メリークリスマス！", color: "#f7d03a" });
      }
    }
    chime(d === DAYS && first);
    setView({ d, fresh: first, locked: false });
    reveal();
  };

  const ring = () => {
    primeAudio();
    setShine((s) => s + 1);
    jingle(all);
  };

  const missed = today >= 1 ? Array.from({ length: Math.min(today, DAYS + 1) - 1 }, (_, i) => i + 1).filter((d) => !open[String(d)]).length : 0;
  const todayOpen = today >= 1 && today <= DAYS && !!open[String(today)];

  return (
    <div className={all ? "hs-ad-box is-all" : "hs-ad-box"}>
      <div className="hs-ad-side">
        <button type="button" className="hs-ad-tree" onClick={ring} aria-describedby="hs-ad-count">
          <span className="sr-only">ツリーを鳴らす</span>
          <span className="hs-ad-tree-art" aria-hidden="true">
            <Pixels rows={TREE} size={TREE_W * 6} className="hs-ad-tree-svg" />
            <svg className="hs-ad-orn" viewBox={`0 0 ${TREE_W} ${TREE_H}`} shapeRendering="crispEdges" key={shine} data-shine={shine > 0 ? "1" : undefined}>
              {/* てっぺんの星（25 こ全部で光る） */}
              <g className={all ? "hs-ad-star is-lit" : "hs-ad-star"}>
                <path d="M15 0h1v1h-1zM14 1h3v1h-3zM12 2h7v1h-7zM13 3h5v1h-5zM13 4h2v1h-2zM16 4h2v1h-2z" />
              </g>
              {ORN_SPOTS.map(([x, y], i) => {
                const d = DAY_AT_SPOT[i];
                const lit = !!open[String(d)];
                // 十字の形の電球（光ると、その日の色・まん中が白くかがやく）
                return (
                  <g key={i} className={lit ? "hs-ad-ball is-lit" : "hs-ad-ball"} style={{ "--i": i } as CSSProperties}>
                    <path d={`M${x - 1} ${y}h3v1h-3zM${x} ${y - 1}h1v3h-1z`} fill={lit ? colorOf(d) : undefined} />
                    {lit && <rect x={x} y={y} width={1} height={1} fill="#ffffff" opacity={0.7} />}
                  </g>
                );
              })}
            </svg>
          </span>
        </button>
        <div className="hs-ad-sum">
          {/* v0.40.0：数は 1 まとまりのまま、せまい画面・大きな字では「かざり」の次で折る（320 幅・字 150% ではみ出していた） */}
          <p id="hs-ad-count" className="hs-ad-count">
            かざり{" "}
            <span className="hs-ad-num">
              <b>{n}</b>
              {"\u00a0/\u00a0"}
              {DAYS}
            </span>
          </p>
          {all ? (
            <p className="hs-ad-note is-all">
              <span className="keep">ぜんぶ開きました！</span>
              <span className="keep">星が光りました。</span>
            </p>
          ) : today === 0 ? (
            <p className="hs-ad-note">{"12 月 1 日から開きます。"}</p>
          ) : (
            <p className="hs-ad-note">
              {today <= DAYS && !todayOpen && <span className="keep">きょうのまどが、光っています。</span>}
              {today > DAYS && <span className="keep">まどは、ぜんぶ開けられます。</span>}
              {missed > 0 && (
                <>
                  <span className="keep">{`開けそびれ ${missed} こ。`}</span>
                  <span className="keep">あとからでも開けられます。</span>
                </>
              )}
            </p>
          )}
        </div>
        <div className="hs-ad-play">
          <p className="hs-ad-tip">
            <span className="keep">ツリーを押すと、</span>
            <span className="keep">電球がまたたきます。</span>
            <span className="keep">音を出すと、</span>
            <span className="keep">曲も鳴ります。</span>
          </p>
          <SoundSwitch className="hs-ad-sound" />
        </div>
      </div>

      <ol className="hs-ad-grid">
        {GRID.map((d) => {
          const isOpen = !!open[String(d)];
          const locked = d > today;
          const isToday = d === today;
          const ready = !isOpen && !locked && !isToday;
          const cls = ["hs-ad-door", isOpen && "is-open", locked && "is-locked", isToday && "is-today", ready && "is-ready", d === DAYS && "is-25", shown?.d === d && "is-sel", view?.fresh && view.d === d && "is-fresh"]
            .filter(Boolean)
            .join(" ");
          const state = isOpen ? "開けた" : locked ? `あと ${d - today} 日` : isToday ? "きょう" : "開けられます";
          return (
            <li key={d}>
              <button
                type="button"
                className={cls}
                style={{ "--door": d === DAYS ? "#f7d03a" : DOOR[GRID.indexOf(d) % DOOR.length] } as CSSProperties}
                aria-disabled={locked || undefined}
                onClick={() => press(d)}
              >
                <span className="hs-ad-in" aria-hidden="true">
                  {isOpen && <GiftIcon d={d} size={30} />}
                </span>
                <span className="hs-ad-face" aria-hidden="true">
                  <span className="hs-ad-num">{d}</span>
                </span>
                {isToday && !isOpen && (
                  <span className="hs-ad-tag" aria-hidden="true">
                    きょう
                  </span>
                )}
                <span className="sr-only">{`12 月 ${d} 日のまど（${state}）`}</span>
                {view?.fresh && view.d === d && (
                  <span className="hs-ad-pop" aria-hidden="true">
                    {[0, 1, 2, 3, 4, 5].map((k) => (
                      <i key={k} style={{ "--k": k } as CSSProperties} />
                    ))}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      <div ref={cardRef} className={shown && !shown.locked ? `hs-ad-card${shown.d === DAYS ? " is-25" : ""}` : "hs-ad-card is-empty"} aria-live="polite">
        {shown && !shown.locked ? (
          <>
            <span className="hs-ad-card-icon" aria-hidden="true" style={{ "--c": colorOf(shown.d) } as CSSProperties}>
              <GiftIcon d={shown.d} size={52} />
            </span>
            <div className="hs-ad-card-body">
              <p className="hs-ad-card-day">{`12/${shown.d} のおくりもの`}</p>
              <p className="hs-ad-card-name">{GIFTS[shown.d - 1].name}</p>
              <p className="hs-ad-card-text">
                {GIFTS[shown.d - 1].text.map((t) => (
                  <span key={t} className="keep">
                    {t}
                  </span>
                ))}
              </p>
            </div>
          </>
        ) : shown?.locked ? (
          <p className="hs-ad-card-hint">
            <span className="keep">{`12 月 ${shown.d} 日のまどは、`}</span>
            <span className="keep">{today === 0 ? "12 月になると開きます。" : `あと ${shown.d - today} 日で開きます。`}</span>
          </p>
        ) : (
          <p className="hs-ad-card-hint">
            {today >= 1 && today <= DAYS ? (
              <>
                <span className="keep">{`きょうは 12 月 ${today} 日。`}</span>
                <span className="keep">光っているまどを、</span>
                <span className="keep">押して開けてみよう。</span>
              </>
            ) : (
              <span className="keep">まどを押すと、おくりものが見られます。</span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
