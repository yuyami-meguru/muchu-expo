"use client";

/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：行事の日。お正月・節分・ひなまつり・七夕・ハロウィン…と、1 年の行事の日にだけ、
 * メニューの下に「きょうは ○○！」の札が出る（一覧は secret-gyoji-data.ts）。［うけとる］で、夢中コインと、行事のものがふってくる。
 * - ふだんは「つぎの 行事：○○（あと N 日）」の 1 行だけ（その端末の日づけで決まるので、画面の側で描く）
 * - 行事の日に来ると、ひみつ「行事の日」（gyoji）。クリスマス（secret-xmas.tsx）・大みそかの日も数える
 * - うけとった日は、その端末の localStorage（muchu-gyoji。「2027-setsubun」の形）にだけ残す。1 つの行事で 1 回
 * - エイプリルフール（4/1）だけは、はじめは「くろ」の札（押すと、たねあかし）
 * v0.54.0：お正月（1/1〜3）と 鏡びらき（1/11）は、お正月モードの 札（oshogatsu-panel.tsx）が 出るので、ここでは 出さない（つぎの 行事だけ）。
 *   見本（/?oshogatsu=…）の あいだは その 日に あわせる（コインも、ひみつも、うけとった しるしも のこさない）
 * 手元（next dev）だけ：?hsDay=2027-02-03 で出る（todayKey）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Pixels } from "@/components/pixel/sprites";
import { useNy } from "./oshogatsu-core";
import { gyojiOf, nextGyoji, type Gyoji } from "./secret-gyoji-data";
import { goTo } from "./secret-later-core";
import { useDay } from "./secret-day";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, primeAudio, requestPlay, unlock } from "./secret-store";
import "../secret-gyoji.css";

const KEY = "muchu-gyoji";
/** ふってくる長さ・数 */
const FALL_MS = 5200;
const FALL_N = 28;

function readGot(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\d{4}-[a-z]+$/.test(x)).slice(-60) : [];
  } catch {
    return [];
  }
}
function writeGot(list: string[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(-60)));
  } catch {
    /* 残せないブラウザでは、この画面のあいだだけ */
  }
}

type Bit = { x: number; d: number; t: number; s: number; r: number; c: string };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const makeBits = (c: readonly string[]): Bit[] => Array.from({ length: FALL_N }, (_, i) => ({ x: rnd(0, 100), d: rnd(0, 1.6), t: rnd(2.2, 3.4), s: rnd(8, 15), r: rnd(-540, 540), c: c[i % c.length] }));
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SecretGyoji() {
  const mine = useDay();
  const ny = useNy();
  const demo = ny.preview !== null;
  const day = mine && demo ? ny.day : mine;
  if (!day) return <div className="hs-gy is-wait" aria-hidden="true" />;
  return <Day key={day} day={day} demo={demo} />;
}

function Day({ day, demo }: { day: string; demo: boolean }) {
  const g = gyojiOf(day);
  const today = g !== null;

  // 行事の日に来た（知らせは、演出が終わるまで待って出る＝secret-toast.tsx）
  useEffect(() => {
    if (!today || demo) return;
    const t = window.setTimeout(() => unlock("gyoji"), 2600);
    return () => window.clearTimeout(t);
  }, [today, demo]);

  if (g && !g.own) return <Card g={g} id={`${day.slice(0, 4)}-${g.id}`} day={day} demo={demo} />;
  return <Next day={day} />;
}

/** ふだん：次の行事まで */
function Next({ day }: { day: string }) {
  const n = nextGyoji(day);
  if (!n) return null;
  return (
    <div className="hs-gy">
      <div className="hm-wrap">
        <p className="hs-gy-next">
          <Pixels rows={n.g.art} size={24} />
          <span>
            <span className="keep">つぎの 行事は、</span>
            <b className="keep">{`${n.md} ${n.g.name}`}</b>
            <span className="keep">{`（あと ${n.left}\u00a0日）`}</span>
          </span>
        </p>
      </div>
    </div>
  );
}

/** 行事の日の札 */
function Card({ g, id, day, demo }: { g: Gyoji; id: string; day: string; demo: boolean }) {
  const [got, setGot] = useState<string[] | null>(null);
  const [bits, setBits] = useState<Bit[] | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const list = useSyncExternalStore(noSub, readOnce, () => EMPTY);
  const mine = got ?? (demo ? EMPTY : list);
  const done = mine.includes(id);
  const n = nextGyoji(day);
  // エイプリルフール：はじめは「くろ」
  const fool = g.id === "uso" && !done;

  const take = () => {
    if (done) return;
    primeAudio();
    const next = [...mine, id];
    setGot(next);
    if (!demo) {
      cache = next;
      writeGot(next);
      addCoins(g.gift);
    }
    if (getSaved().sound) [0, 4, 7, 12, 16].forEach((x, i) => playNote({ n: x, kind: "bell", v: 0.4 }, undefined, undefined, i * 0.09));
    if (reduced()) return;
    setBits(makeBits(g.fall.c));
    timer.current = window.setTimeout(() => setBits(null), FALL_MS);
  };
  const act = () => {
    if (g.act?.play) requestPlay([g.act.play]);
    if (g.act?.go) goTo(g.act.go);
  };

  return (
    <div className="hs-gy">
      <div className="hm-wrap">
        <div className={done ? "hs-gy-in is-done" : "hs-gy-in"} style={{ "--gy": g.color } as CSSProperties}>
          <span className="hs-gy-art">
            <Pixels rows={g.art} size={64} />
          </span>
          <div className="hs-gy-t">
            <b>
              {fool ? (
                "だいじな おしらせ"
              ) : (
                <>
                  <span className="keep">きょうは、</span>
                  <span className="keep">{`${g.name}！`}</span>
                </>
              )}
            </b>
            <span role="status">
              {fool ? (
                <>
                  <span className="keep">きょうから、しろは</span>
                  <span className="keep">「くろ」に なりました。</span>
                  <span className="keep">これからは、くろと</span>
                  <span className="keep">よんでください。</span>
                </>
              ) : (
                <>
                  {g.say.map((x, i) => (
                    <span key={x} className="keep">{`${i === 0 ? "「" : ""}${x}${i === g.say.length - 1 ? "」" : ""}`}</span>
                  ))}
                  {done && <span className="keep hs-gy-got">{`夢中コインを ${g.gift}\u00a0まい もらいました。`}</span>}
                </>
              )}
            </span>
          </div>
          <div className="hs-gy-btns">
            {!done && (
              <button type="button" className="hs-gy-btn" onClick={take}>
                {fool ? "ええっ！？" : `うけとる（コイン ${g.gift}\u00a0まい）`}
              </button>
            )}
            {done && g.act && (
              <button type="button" className="hs-gy-btn is-sub" onClick={act}>
                {g.act.label}
              </button>
            )}
          </div>
        </div>
        {done && n && <p className="hs-gy-after">{`つぎの 行事は、${n.md} ${n.g.name}（あと ${n.left}\u00a0日）`}</p>}
      </div>
      {bits &&
        createPortal(
          <div className="hs-gy-fall" aria-hidden="true">
            {bits.map((b, i) => (
              <i key={i} style={{ left: `${b.x}%`, width: b.s, height: b.s, background: b.c, borderRadius: g.fall.r, animationDelay: `${b.d}s`, animationDuration: `${b.t}s`, "--r": `${b.r}deg` } as CSSProperties} />
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

const EMPTY: string[] = [];
const noSub = () => () => {};
let cache: string[] | null = null;
/** その端末の記録（はじめの 1 回だけ読む。同じものを返す） */
function readOnce() {
  cache ??= readGot();
  return cache;
}
