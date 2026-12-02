"use client";

/*
 * v0.43.0（2026-12-02 ユーザー「13 周目も足す」）：クリスマスのプレゼント。
 * 見る人の端末の日づけで、12 月 24 日・25 日だけ、メニューの下に「しろから プレゼント」の札。［あける］と、夢中コイン +GIFT と、
 * 8 色のきらめき。1 日 1 回ずつ（24 日と 25 日で 2 回）。その端末の localStorage（muchu-xmas）にだけ残す
 * - ひみつは増やさない（1 年に 2 日しか来ないので、ほかの日に来た人が、ぜんぶそろえられなくなる）。ふだんは何も出さない
 * 手元（next dev）だけ：?hsDay=2026-12-24 で出る（todayKey）
 */
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { Pixels } from "@/components/pixel/sprites";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, primeAudio, todayKey } from "./secret-store";
import "../secret-xmas.css";

const KEY = "muchu-xmas";
/** プレゼントの中身（夢中コイン） */
const GIFT = 20;

/** 箱（りぼんつき）。1 文字 1 マス。色は sprites.tsx の PAL */
const BOX = [
  "....rr..rr....",
  "...rkkrrkkr...",
  "....rrrrrr....",
  "kkkkkkkkkkkkkk",
  "kggggrrrrggggk",
  "kggggrrrrggggk",
  "kkkkkkkkkkkkkk",
  "kggggrrrrggggk",
  "kggggrrrrggggk",
  "kggggrrrrggggk",
  "kggggrrrrggggk",
  "kkkkkkkkkkkkkk",
] as const;
/** あいた箱（ハートがとびだす） */
const OPENED = [
  "...rr....rr...",
  "..rrrr..rrrr..",
  "..rrrrrrrrrr..",
  "...rrrrrrrr...",
  "....rrrrrr....",
  ".....rrrr.....",
  "......rr......",
  "kkkkkkkkkkkkkk",
  "kggggrrrrggggk",
  "kggggrrrrggggk",
  "kggggrrrrggggk",
  "kkkkkkkkkkkkkk",
] as const;

const noSub = () => () => {};
/** 画面の側で読みこんだあとだけ true（サーバーの HTML には入れない） */
const useClient = () =>
  useSyncExternalStore(
    noSub,
    () => true,
    () => false,
  );

/** クリスマスの日（12/24・12/25） */
const isXmas = (day: string) => day.slice(5) === "12-24" || day.slice(5) === "12-25";

/** その端末であけた日（YYYY-MM-DD） */
function readOpened(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(-20) : [];
  } catch {
    return [];
  }
}
function writeOpened(list: string[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(-20)));
  } catch {
    /* 残せないブラウザでは、この画面のあいだだけ（もう一度開くと、またあけられる） */
  }
}

export function SecretXmas() {
  const client = useClient();
  const [opened, setOpened] = useState<string[] | null>(null);
  if (!client) return null;
  const day = todayKey();
  if (!isXmas(day)) return null;
  const list = opened ?? readOpened();
  const done = list.includes(day);

  const open = () => {
    if (done) return;
    primeAudio();
    const next = [...list, day];
    writeOpened(next);
    setOpened(next);
    addCoins(GIFT);
    if (getSaved().sound) [0, 4, 7, 12].forEach((n, i) => playNote({ n, kind: "bell", v: 0.45 }, undefined, undefined, i * 0.1));
  };

  return (
    <div className="hs-xm">
      <div className="hm-wrap">
        <div className={done ? "hs-xm-in is-open" : "hs-xm-in"}>
          <Pixels rows={done ? OPENED : BOX} size={64} className="hs-xm-box" />
          <div className="hs-xm-t">
            <b>メリークリスマス！</b>
            <span role="status">
              {done ? (
                <>
                  <span className="keep">{`しろから、夢中コインを ${GIFT}\u00a0まい もらいました。`}</span>
                  <span className="keep">よい クリスマスを！</span>
                </>
              ) : (
                <>
                  <span className="keep">しろから、プレゼントです。</span>
                  <span className="keep">{`あけると 夢中コイン ${GIFT}\u00a0まい。`}</span>
                </>
              )}
            </span>
          </div>
          {!done && (
            <button type="button" className="hs-xm-btn" onClick={open}>
              あける
            </button>
          )}
          {done && (
            <span className="hs-xm-dots" aria-hidden="true">
              {["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"].map((c, i) => (
                <i key={c} style={{ background: c, "--i": i } as CSSProperties} />
              ))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
