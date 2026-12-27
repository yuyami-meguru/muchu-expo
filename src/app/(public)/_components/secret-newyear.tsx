"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { nyIsOff, previewNow } from "./oshogatsu-core";
import { emit, getSaved } from "./secret-store";
import { playNote } from "./secret-sound";
import "../secret-newyear.css";

/*
 * 大みそかのカウントダウン（v0.41.0。2026-12-01 ユーザー「11 周目も足す」）。その夜だけのしかけ。
 * 見る人の端末の時計で、12 月 31 日の 23 時から：
 * - メニューの下に札「2027 年まで あと 12:34」（1 秒ごと）
 * - 23:59:50 から：画面いっぱいに大きな数字 10 → 1（押すと閉じる）。音を出す人には、1 秒ごとに小さな音
 * - 0:00：「2027」「あけましておめでとう！」→ 花火の演出（おまけの演出「はなび」）が始まる（そのとき画面を見ていて、動きを減らす設定でない人だけ）
 * - 0:00〜0:30：札は「あけましておめでとう！」。v0.54.0 からは、0 時に 表紙と 札も お正月に かわる（oshogatsu-parts.tsx）
 * ひみつ（ノート）は増やさない（1 年に 1 回しか来ない時刻なので、ほかの日に来た人が全部そろえられなくなる）
 * ふだんは何も出さない（15 秒ごとに時計を見るだけ。23 時からの 1 時間半だけ、もっと細かく見る）
 * v0.54.0：かざりを しまって いる 人（クッキー hs-ny-off）には 出さない。見本（/?oshogatsu=count）は 23:59:40 から
 * 手元（next dev）だけ：?hsNy=2026-12-31T23:59:40 のように、時刻を変えて見られる
 */

type Phase = "none" | "count" | "final" | "zero" | "after";
type View = { phase: Phase; left: number; year: number };

/** 大きな数字を出しはじめる、0 時の何ミリ秒前か */
const FINAL_MS = 10_000;
/** 0 時の「2027」を出しておく長さ（このあと花火） */
const ZERO_MS = 2_400;
/** 0 時からの「あけましておめでとう」の札の長さ */
const AFTER_MS = 30 * 60_000;

const stamp = () => Date.now();

/** 見本の 時計・手元だけの ?hsNy= で時計をずらす（ふだんは 0） */
function devOffset() {
  const pv = previewNow();
  if (pv !== null) return pv - stamp();
  if (process.env.NODE_ENV === "production") return 0;
  const q = new URLSearchParams(window.location.search).get("hsNy");
  if (!q) return 0;
  const t = new Date(q).getTime();
  return Number.isFinite(t) ? t - stamp() : 0;
}

/** いまの様子（その端末の時計で） */
function viewAt(now: number): View {
  const d = new Date(now);
  const y = d.getFullYear();
  // 次の 1 月 1 日 0 時（12 月のときは来年の、1 月のときはことしの）
  const midnight = d.getMonth() === 11 ? new Date(y + 1, 0, 1).getTime() : new Date(y, 0, 1).getTime();
  const left = midnight - now;
  if (d.getMonth() === 11 && d.getDate() === 31 && d.getHours() === 23) return { phase: left <= FINAL_MS ? "final" : "count", left, year: y + 1 };
  if (d.getMonth() === 0 && d.getDate() === 1 && now - midnight < AFTER_MS) return { phase: now - midnight < ZERO_MS ? "zero" : "after", left: 0, year: y };
  return { phase: "none", left, year: y };
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function SecretNewYear() {
  const [view, setView] = useState<View | null>(null);
  // 大きな数字を閉じた年（押して閉じたら、その年はもう出さない）
  const [closed, setClosed] = useState(0);

  useEffect(() => {
    const off = devOffset();
    const demo = previewNow() !== null;
    let timer = 0;
    let last: View | null = null;
    let lastSec = -1;
    let fired = false;
    const tick = () => {
      const now = stamp() + off;
      const real = viewAt(now);
      const v: View = !demo && real.phase !== "none" && nyIsOff() ? { ...real, phase: "none" } : real;
      // 0 時：花火の演出（見ている人だけ。動きを減らす設定の人には出さない）
      if (v.phase === "zero" && last && last.phase === "final" && !fired) {
        fired = true;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (getSaved().sound) [0, 4, 7, 12].forEach((n, i) => playNote({ n, kind: "bell", v: 0.5 }, undefined, undefined, i * 0.12));
        emit({ type: "toast", title: "あけましておめでとう！", sub: `${v.year} 年も、それぞれの色で。`, color: "#e2453c" });
        if (!reduce && document.visibilityState === "visible") window.setTimeout(() => emit({ type: "play", ids: ["hanabi"], mode: "one" }), ZERO_MS);
      }
      // 最後の 10 秒：1 秒ごとに小さな音（音を出す人だけ）
      if (v.phase === "final") {
        const sec = Math.ceil(v.left / 1000);
        if (sec !== lastSec) {
          lastSec = sec;
          if (getSaved().sound) playNote({ n: 12 + (10 - Math.min(10, sec)), kind: "chip", v: 0.3 });
        }
      }
      // 画面は 1 秒の区切り（数字）か、様子が変わったときだけ描き直す
      if (!last || last.phase !== v.phase || Math.ceil(last.left / 1000) !== Math.ceil(v.left / 1000)) setView(v);
      last = v;
      // 23 時からの 1 時間半は細かく、ほかは 15 秒ごと
      const near = v.phase !== "none" || (v.left > 0 && v.left < 61 * 60_000);
      timer = window.setTimeout(tick, near ? 200 : 15_000);
    };
    const raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, []);

  if (!view || view.phase === "none") return null;
  const big = (view.phase === "final" || view.phase === "zero") && closed !== view.year;
  const sec = Math.max(1, Math.ceil(view.left / 1000));
  return (
    <div className="hs-ny">
      <div className="hm-wrap">
        <p className={view.phase === "count" || view.phase === "final" ? "hs-ny-in" : "hs-ny-in is-new"} role="status">
          <Sprite name="sparkle" size={26} className="hs-ny-icon" />
          {view.phase === "count" || view.phase === "final" ? (
            <span className="hs-ny-t">
              <span className="keep">{`${view.year} 年まで`}</span>{" "}
              <span className="keep">
                あと <b className="hs-ny-left">{mmss(view.left)}</b>
              </span>
              <small className="hs-ny-sub">
                <span className="keep">0 時に、このページで</span>
                <span className="keep">花火があがります。</span>
              </small>
            </span>
          ) : (
            <span className="hs-ny-t">
              <span className="keep">あけましておめでとう！</span>{" "}
              <span className="keep">{`${view.year} 年も、それぞれの色で。`}</span>
            </span>
          )}
        </p>
      </div>
      {big &&
        createPortal(
          <div className="hs-ny-big" role="dialog" aria-modal="false" aria-label={view.phase === "zero" ? `${view.year} 年、あけましておめでとう` : `${view.year} 年まで、あと ${sec} 秒`}>
            {view.phase === "final" ? (
              <>
                <p className="hs-ny-cap">{`${view.year} 年まで`}</p>
                <p key={sec} className="hs-ny-num" aria-hidden="true">
                  {sec}
                </p>
              </>
            ) : (
              <>
                <p className="hs-ny-num is-year" aria-hidden="true">
                  {view.year}
                </p>
                <p className="hs-ny-cap">あけましておめでとう！</p>
              </>
            )}
            <button type="button" className="hs-ny-x" onClick={() => setClosed(view.year)}>
              とじる
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
