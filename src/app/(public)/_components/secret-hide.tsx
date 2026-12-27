"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { DressedShiro } from "./secret-shiro";
import { onBuilt } from "./secret-later-core";
import { useDay } from "./secret-day";
import { emit, getSaved, primeAudio, track, unlock } from "./secret-store";
import { playNote } from "./secret-sound";
import "../secret-hide.css";

/*
 * しろをさがせ（v0.39.0。2026-12-01 ユーザー「9 周目も足す」）。
 * 夢中ジャンプを走る「しろ」が、毎日（その端末の日づけで）ちがう章にかくれて、画面の右か左のはしから、ちらっとのぞいている。
 * 見つけて押すと「みつかっちゃった！」。はじめて見つけると、ひみつ「しろ、見つけた」。きょうのおねがい「かくれている『しろ』を見つける」も数える。
 * - かくれる所は、章（section）の下のあき（padding）。中身のボタンにはかぶらない。どの章かは日づけから決まる（毎日かわる）
 * - メニューの下の札に、きょうのようすと［ヒント］（章の名前と、右か左か）
 * - 見つけた日は、その端末の localStorage（muchu-hide）にだけ残す
 */

/** かくれる章（ページにある章だけから選ぶ。12 月のまどは 12 月だけ・おねがいは札のすぐ下なので入れない） */
const SPOTS = ["hs-th", "hs-card", "hs-band", "hs-mb", "hs-rh", "hs-jp", "hs-paint", "hs-fr", "hs-mk", "hs-cp", "hs-mt", "hs-rec", "hs-bc", "hs-tg", "hs-nb", "hs-ad"];
/**
 * v0.40.0 で足した章（しろのぼうけん・紙ずもう・白紙ふくわらい）は、公開した次の日から（その日のかくれ場所が、とちゅうで変わらないように）。
 * 選び方は日づけの数を章の数で割ったあまりなので、章を足すと、その日からの場所が変わる
 */
const SPOTS_V40 = ["hs-st", "hs-sm", "hs-fk"];
/** v0.41.0：まちがいさがし・夢中万博クイズ・タイムカプセル（同じく 12/2 から） */
const SPOTS_V41 = ["hs-mc", "hs-qz", "hs-tc"];
/** v0.42.0 の 3 章（だるまさんがころんだ・白紙きりえ・夢中万博すごろく）。公開した次の日（12/3）から */
const SPOTS_V42 = ["hs-dr", "hs-kr", "hs-sg"];
const V42_FROM = "2026-12-03";
/** v0.43.0 の 3 章（しろのおきがえ・5 びょうチャレンジ・あっちむいてホイ）。公開した次の日から */
const SPOTS_V43 = ["hs-kc", "hs-mg", "hs-ah"];
const V43_FROM = "2026-12-04";
/** v0.44.0 の 3 章（しろのおへや・白紙リバーシ・しろの花だん）。公開した次の日から */
const SPOTS_V44 = ["hs-ro", "hs-rv", "hs-gd"];
const V44_FROM = "2026-12-04";
/** v0.45.0 の 4 章（しろのおでかけ・紙だまゴルフ・いろかさね・白紙ロジック）。12/5 から */
const SPOTS_V45 = ["hs-od", "hs-pg", "hs-ks", "hs-lg"];
const V45_FROM = "2026-12-05";
/** v0.46.0 の 4 章（しろのつりぼり・紙つみタワー・パラパラ工房・しろのなぞとき）。12/7 から */
const SPOTS_V46 = ["hs-fs", "hs-tw", "hs-pp", "hs-nz"];
const V46_FROM = "2026-12-07";
/** v0.47.0 の 4 章（ドレミ あてっこ・白紙ピンボール・白紙めいろ・しろと しりとり）。12/8 から */
const SPOTS_V47 = ["hs-oa", "hs-pb", "hs-mz", "hs-sr"];
const V47_FROM = "2026-12-08";
/** v0.48.0 の 6 章（クレープやさん・紙けんだま・紙ひこうき・白紙ごま・白紙せんろ・しろと かるた）。12/10 から */
const SPOTS_V48 = ["hs-cr", "hs-kd", "hs-hk", "hs-gm", "hs-sn", "hs-kt"];
const V48_FROM = "2026-12-10";
/** v0.49.0 の 6 章（白紙だこ・はねつき・おはじき・おせちの じゅうばこ・タングラム・ねんがじょう）。12/11 から */
const SPOTS_V49 = ["hs-tk", "hs-hn", "hs-oh", "hs-os", "hs-tn", "hs-ng"];
const V49_FROM = "2026-12-11";
/** v0.50.0 の 6 章（まねっこ ドレミ・もちつき・だるまおとし・ひとふで・どこかな？・ゆきだるま）。12/13 から */
const SPOTS_V50 = ["hs-mn", "hs-mo", "hs-do", "hs-hf", "hs-dk", "hs-yd"];
const V50_FROM = "2026-12-13";
/** v0.51.0 の 6 章（かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケー）。12/17 から */
const SPOTS_V51 = ["hs-kg", "hs-og", "hs-pr", "hs-ko", "hs-gs", "hs-hy"];
const V51_FROM = "2026-12-17";
/** v0.52.0 の 6 章（おおそうじ・スケート・コップけんばん・たけとんぼ・はんこ・だんごや）。12/20 から */
const SPOTS_V52 = ["hs-ok", "hs-sk", "hs-kb", "hs-tb", "hs-hc", "hs-dg"];
const V52_FROM = "2026-12-20";
/** v0.53.0 の 6 章（でんしゃ・もぐら・まんげきょう・かげえ・ねこが ねてるよ・てじな）。12/23 から */
const SPOTS_V53 = ["hs-un", "hs-mr", "hs-my", "hs-ke", "hs-nk", "hs-tj"];
const V53_FROM = "2026-12-23";
/** v0.54.0 の 2 章（じょやの かね・しろと はつもうで）。大みそかから */
const SPOTS_V54 = ["hs-jk", "hs-hm"];
const V54_FROM = "2026-12-31";
const V40_FROM = "2026-12-02";

/* ───── 見つけた日（localStorage） ───── */

const KEY = "muchu-hide";
type Rec = { v: 1; days: string[] };
const EMPTY: Rec = { v: 1, days: [] };
let rec: Rec = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Rec>;
    const days = Array.isArray(v?.days) ? v.days.filter((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)) : [];
    return { v: 1, days: [...new Set(days)].slice(-120) };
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
function addDay(day: string) {
  const cur = getRec();
  if (cur.days.includes(day)) return cur.days.length;
  rec = { v: 1, days: [...cur.days, day].slice(-120) };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは見つけたまま */
  }
  for (const f of subs) f();
  return rec.days.length;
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

/* ───── きょうのかくれ場所 ───── */

function seedOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

type Spot = { el: HTMLElement; name: string; side: "l" | "r" };

/**
 * その日のかくれ場所（ページにある章から、日づけで 1 つ）。
 * v0.45.0：あとから組み立てる章は、仮の章（見出しだけ）でも数える（どの章も、下のあきは 56px）
 */
function findSpot(day: string): Spot | null {
  const list = (day >= V40_FROM ? [...SPOTS, ...SPOTS_V40, ...SPOTS_V41, ...(day >= V42_FROM ? SPOTS_V42 : []), ...(day >= V43_FROM ? SPOTS_V43 : []), ...(day >= V44_FROM ? SPOTS_V44 : []), ...(day >= V45_FROM ? SPOTS_V45 : []), ...(day >= V46_FROM ? SPOTS_V46 : []), ...(day >= V47_FROM ? SPOTS_V47 : []), ...(day >= V48_FROM ? SPOTS_V48 : []), ...(day >= V49_FROM ? SPOTS_V49 : []), ...(day >= V50_FROM ? SPOTS_V50 : []), ...(day >= V51_FROM ? SPOTS_V51 : []), ...(day >= V52_FROM ? SPOTS_V52 : []), ...(day >= V53_FROM ? SPOTS_V53 : []), ...(day >= V54_FROM ? SPOTS_V54 : [])] : SPOTS).map((c) => document.querySelector<HTMLElement>(`section.${c}`)).filter(
    (el): el is HTMLElement => !!el && el.offsetHeight > 0,
  );
  if (!list.length) return null;
  // v0.45.0：12/5 からは、印をつけて選び直し（同じ章に 8 日以内にまた来ないように。印が無いと、夢中リズムが 10 日で 5 回だった。.work/v045/hidesalt2.mjs）
  // v0.46.0：12/7 からは、4 章を足して選び直し（同じく 8 日以内にまた来ない。.work/v045/hidesalt3.mjs）
  // v0.47.0：12/8 からは、さらに 4 章を足して選び直し（同じ章に 10 日以内にまた来ない。.work/v045/hidesalt4.mjs）
  // v0.48.0：12/10 からは、6 章を足して選び直し（同じ章に 11 日以内にまた来ない。.work/v045/hidesalt5.mjs）
  // v0.49.0：12/11 からは、6 章を足して選び直し（同じ章に 9 日以内にまた来ない・新しい 6 章は 12/25 までに。.work/v045/hidesalt6c.mjs）
  // v0.50.0：12/13 からは、6 章を足して選び直し（同じ章に 10 日以内にまた来ない・新しい 6 章は 12/31 までに。.work/v045/hidesalt7.mjs）
  // v0.51.0：12/17 からは、6 章を足して選び直し（同じ章に 9 日以内にまた来ない・新しい 6 章は 12/28 までに。.work/v045/hidesalt8.mjs）
  // v0.52.0：12/20 からは、6 章を足して選び直し（同じ章に 8 日以内にまた来ない・新しい 6 章は 1/3 までに。.work/v045/hidesalt9.mjs）
  // v0.53.0：12/23 からは、6 章を足して選び直し（同じ章に 8 日以内にまた来ない。.work/v045/hidesalt10.mjs）
  // v0.54.0：大みそかからは、2 章を足して選び直し（2/10 まで、同じ章に 30 日以内にまた来ない。大みそかは じょやの かね。.work/v0540/salt54.mjs）
  const h = seedOf(day >= V54_FROM ? `${day}:shiro#14786972` : day >= V53_FROM ? `${day}:shiro#9515156` : day >= V52_FROM ? `${day}:shiro#452899` : day >= V51_FROM ? `${day}:shiro#3358345` : day >= V50_FROM ? `${day}:shiro#1559264` : day >= V49_FROM ? `${day}:shiro#1602009` : day >= V48_FROM ? `${day}:shiro#2484320` : day >= V47_FROM ? `${day}:shiro#4402592` : day >= V46_FROM ? `${day}:shiro#7525520` : day >= V45_FROM ? `${day}:shiro#2096970` : `${day}:shiro`);
  const el = list[h % list.length];
  const name = (el.querySelector("h2")?.textContent ?? "").replace(/\s+/g, " ").trim() || "どこかの章";
  return { el, name, side: (h >>> 7) & 1 ? "r" : "l" };
}

/** 見つけた音（「音を出す」にした人だけ） */
function yay() {
  if (!getSaved().sound) return;
  [12, 16, 19, 24].forEach((n, k) => playNote({ n, kind: "chip", v: 0.4 }, undefined, undefined, k * 0.08));
}

/** 見つけたときの「みつかっちゃった！」を出しておく長さ */
const YAY_MS = 2600;

export function SecretHide() {
  const day = useDay();
  const r = useRec();
  const found = !!day && r.days.includes(day);
  // 見つけた日の「みつかっちゃった！」（その日づけ。消えるまで）
  const [cele, setCele] = useState<string | null>(null);
  const [spotState, setSpotState] = useState<{ day: string; spot: Spot | null } | null>(null);
  const [hintDay, setHintDay] = useState("");
  const spot = spotState && spotState.day === day ? spotState.spot : null;

  // 章が描かれたあとに、きょうのかくれ場所を探す（日づけがかわったら、探し直す）
  // v0.45.0：かくれている章が、仮の章から本物に入れかわったら、そこへ移る
  useEffect(() => {
    if (!day) return;
    const look = () => setSpotState({ day, spot: findSpot(day) });
    const raf = window.requestAnimationFrame(look);
    const off = onBuilt(() => {
      if (!document.querySelector(".hs-hide-anchor")) look();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      off();
    };
  }, [day]);

  const catchIt = () => {
    if (!day || cele) return;
    primeAudio();
    const n = addDay(day);
    setCele(day);
    yay();
    unlock("hide");
    // v0.51.0：ちがう日に 5 回 見つけたら、ひみつ「かくれんぼ名人」（見つけた知らせの あとに）
    if (n >= 5) window.setTimeout(() => unlock("kakurenbo"), 1400);
    track("hide");
    emit({ type: "toast", title: "しろを見つけた！", sub: n === 1 ? "あしたも、どこかにかくれます" : `見つけた日 ${n} 日。あしたも、どこかにかくれます`, color: "#7fd0f5" });
    window.setTimeout(() => setCele(null), YAY_MS);
  };

  const showPeek = !!day && !!spot && (!found || cele === day);
  const hint = hintDay === day && !!spot && !found;

  return (
    <div id="hs-hide" className="hs-hide">
      <div className="hm-wrap">
        <div className={found ? "hs-hide-in is-found" : "hs-hide-in"}>
          <Sprite name="shiro" size={30} className="hs-hide-icon" />
          <p className="hs-hide-t">
            {found ? (
              <>
                <span className="keep">きょうの「しろ」、</span>
                <span className="keep">見つけました！</span>
                <small className="hs-hide-n">{`見つけた日 ${r.days.length} 日`}</small>
              </>
            ) : (
              <>
                <span className="keep">きょうも、どこかに</span>
                <span className="keep">「しろ」がかくれています。</span>
              </>
            )}
          </p>
          {!found && spot && (
            <button type="button" className="hs-hide-btn" aria-expanded={hint} onClick={() => setHintDay(day)}>
              ヒント
            </button>
          )}
        </div>
        {hint && spot && (
          <p className="hs-hide-hint" role="status">
            <span className="keep">{`ヒント：「${spot.name}」の章の下のほう、`}</span>
            <span className="keep">{`画面の${spot.side === "r" ? "右" : "左"}のはしから、のぞいています。`}</span>
          </p>
        )}
      </div>
      {showPeek &&
        spot &&
        createPortal(
          <div className="hs-hide-anchor">
            {cele === day ? (
              <span className={`hs-hide-yay is-${spot.side}`} aria-hidden="true">
                <span className="hs-hide-say">みつかっちゃった！</span>
                <span className="hs-hide-jump">
                  <DressedShiro size={40} />
                </span>
              </span>
            ) : (
              <button type="button" className={`hs-hide-peek is-${spot.side}`} onClick={catchIt}>
                <span className="hs-hide-clip" aria-hidden="true">
                  <span className="hs-hide-kid">
                    <DressedShiro size={40} />
                  </span>
                </span>
                <span className="sr-only">かくれている「しろ」（押すと、見つけた！）</span>
              </button>
            )}
          </div>,
          spot.el,
        )}
    </div>
  );
}
