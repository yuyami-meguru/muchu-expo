"use client";

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/*
 * 「当日の数字」の棒グラフ：15 分ごとの、サイトを開いていた端末の数。
 * 本番（10:00〜14:00）の棒だけ色をつけ、ほかは灰色（本番の時間を目立たせる）。いちばん高い棒にだけ数を書く。
 * 指・マウスをのせる／押す、または ←→ キーで、その 15 分の数が出る（数は下の「表で見る」でも全部読める）。
 */

const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

export function DayChart({ values, fromMin, open, label }: { values: number[]; fromMin: number; open: [number, number]; label: string }) {
  const n = values.length;
  const top = Math.max(10, Math.ceil(Math.max(...values) / 10) * 10);
  const ticks = Array.from({ length: top / 10 + 1 }, (_, i) => i * 10);
  const peak = values.indexOf(Math.max(...values));
  const [at, setAt] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const liveId = useId();
  const span = (i: number) => `${hm(fromMin + i * 15)}〜${hm(fromMin + (i + 1) * 15)}`;
  const pct = (v: number) => `${(v / top) * 100}%`;

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = plot.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    setAt(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const cur = at ?? peak;
    const next = e.key === "ArrowRight" ? cur + 1 : e.key === "ArrowLeft" ? cur - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (e.key === "Escape") return setAt(null);
    if (next === null) return;
    e.preventDefault();
    setAt(Math.min(n - 1, Math.max(0, next)));
  };

  // 時刻の目もり（2 時間ごと）
  const hours = Array.from({ length: Math.floor(n / 8) + 1 }, (_, k) => k * 8);
  // 吹き出しは、はしの棒では内側へ寄せる
  const tipSide = at === null ? "" : at < n * 0.15 ? " is-left" : at > n * 0.85 ? " is-right" : "";

  return (
    <div className="hx-chart">
      <div className="hx-chart-frame">
        <div className="hx-chart-y" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ bottom: pct(t) }}>
              {t}
            </span>
          ))}
        </div>
        <div
          ref={plot}
          className="hx-chart-plot"
          role="group"
          tabIndex={0}
          aria-label={`${label}。左右の矢印キーで、15 分ずつ数を読めます`}
          aria-describedby={liveId}
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
          onFocus={() => setAt((a) => a ?? peak)}
          onBlur={() => setAt(null)}
          onKeyDown={onKey}
        >
          {ticks.map((t) => (
            <i key={t} className={t === 0 ? "hx-grid is-base" : "hx-grid"} style={{ bottom: pct(t) }} aria-hidden="true" />
          ))}
          <div className="hx-chart-open" style={{ left: `${(open[0] / n) * 100}%`, width: `${((open[1] - open[0]) / n) * 100}%` }} aria-hidden="true">
            <span>本番</span>
          </div>
          <ol className="hx-cols" aria-hidden="true">
            {values.map((v, i) => (
              <li key={i} className={(i >= open[0] && i < open[1] ? "is-open" : "") + (i === at ? " is-at" : "")}>
                <i style={{ height: pct(v) }} />
              </li>
            ))}
          </ol>
          {at === null && (
            <span className="hx-peak" style={{ left: `${((peak + 0.5) / n) * 100}%`, bottom: pct(values[peak]) }} aria-hidden="true">
              {values[peak]}
              <small>台</small>
            </span>
          )}
          {at !== null && (
            <div className={`hx-tip${tipSide}`} style={{ left: `${((at + 0.5) / n) * 100}%`, bottom: pct(values[at]) }} aria-hidden="true">
              <b>
                {values[at]}
                <small>台</small>
              </b>
              <span>{span(at)}</span>
            </div>
          )}
        </div>
      </div>
      <div className="hx-chart-x" aria-hidden="true">
        {hours.map((i) => (
          <span key={i} style={{ left: `${(i / n) * 100}%` }} className={i === 0 ? "is-first" : i === n ? "is-last" : undefined}>
            {Math.floor((fromMin + i * 15) / 60)}時
          </span>
        ))}
      </div>
      <p id={liveId} className="sr-only" aria-live="polite">
        {at === null ? "" : `${span(at)}、${values[at]} 台`}
      </p>
    </div>
  );
}
