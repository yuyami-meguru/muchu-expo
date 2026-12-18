"use client";

/*
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」）：かくれたしかけ「にらめっこ」（niramekko）。
 * ゲームの ページの いちばん 下に しろが いる。しろを ずーっと（8 秒）おさえて いると、へんな 顔を 8 つ つづけて する
 * （1 秒に 1 つ。下の 8 つの 丸が 8 色で ともる）。さいごまで はなさなければ、しろが ふきだして まけ＝ひみつ。
 * とちゅうで はなすと「はなしちゃった」。2 回めからは、顔の 順番が 変わる。
 * キーボードは、えらんで スペースか Enter を おしつづける。動きを 減らす 設定の 人には、ゆれない
 * 手元（next dev）だけ：window.__muchuNiramekko.win()
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { playNote } from "../_components/secret-sound";
import { getSaved, primeAudio, unlock } from "../_components/secret-store";
import "./niramekko.css";

const INK = "#1f2547";
const WHITE = "#ffffff";
const SHADE = "#c9d3e6";
const RED = "#e2453c";
const PINK = "#ee82b4";
const SKY = "#7fd0f5";
const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
/** x, y, 幅, 高さ, 色（24 × 24 の ドット絵） */
type R = readonly [number, number, number, number, string];

/** 頭（紙の 顔と 白い バンダナ。目と 口は 顔ごとに） */
const HEAD: readonly R[] = [
  [5, 1, 15, 1, INK], [4, 2, 1, 20, INK], [20, 2, 1, 20, INK], [5, 22, 15, 1, INK],
  [5, 2, 15, 20, WHITE], [19, 2, 1, 2, SHADE], [5, 21, 15, 1, SHADE],
  [2, 4, 20, 1, INK], [2, 8, 20, 1, INK], [1, 5, 1, 3, INK], [22, 5, 1, 3, INK], [2, 5, 20, 3, WHITE], [2, 7, 20, 1, SHADE],
  [1, 8, 1, 4, INK], [2, 9, 1, 2, WHITE], [3, 9, 1, 3, INK], [2, 11, 1, 1, INK],
];
const lineEyes: readonly R[] = [[8, 13, 3, 1, INK], [15, 13, 3, 1, INK]];

const FACES: readonly { name: string; say: string; parts: readonly R[]; cls?: string }[] = [
  { name: "すまし顔", say: "むむっ…", parts: [[9, 11, 2, 4, INK], [15, 11, 2, 4, INK], [12, 18, 2, 1, INK]] },
  {
    name: "ほっぺ ぷくー", say: "ぷくーっ",
    parts: [...lineEyes, [2, 14, 1, 5, INK], [3, 13, 2, 1, INK], [3, 19, 2, 1, INK], [3, 14, 2, 5, WHITE], [22, 14, 1, 5, INK], [20, 13, 2, 1, INK], [20, 19, 2, 1, INK], [20, 14, 2, 5, WHITE], [4, 15, 3, 3, PINK], [18, 15, 3, 3, PINK], [12, 17, 1, 1, INK], [13, 17, 1, 1, INK], [12, 18, 2, 1, RED]],
  },
  {
    name: "より目", say: "これなら どうだ！",
    parts: [[7, 10, 5, 1, INK], [7, 15, 5, 1, INK], [6, 11, 1, 4, INK], [12, 10, 1, 6, INK], [7, 11, 5, 4, WHITE], [10, 12, 2, 2, INK], [13, 10, 5, 1, INK], [13, 15, 5, 1, INK], [18, 11, 1, 4, INK], [13, 11, 5, 4, WHITE], [13, 12, 2, 2, INK], [10, 18, 1, 1, INK], [11, 19, 4, 1, INK], [15, 18, 1, 1, INK]],
  },
  {
    name: "ぐるぐる目", say: "ぐるぐる ぐる〜",
    parts: [[7, 10, 5, 1, INK], [11, 11, 1, 4, INK], [7, 14, 4, 1, INK], [7, 12, 1, 2, INK], [8, 12, 2, 1, INK], [14, 10, 5, 1, INK], [18, 11, 1, 4, INK], [14, 14, 4, 1, INK], [14, 12, 1, 2, INK], [15, 12, 2, 1, INK], [9, 18, 2, 1, INK], [11, 19, 2, 1, INK], [13, 18, 2, 1, INK], [15, 19, 2, 1, INK]],
  },
  {
    name: "たこの 口", say: "ちゅーっ",
    parts: [[8, 12, 1, 1, INK], [9, 11, 1, 1, INK], [10, 12, 1, 1, INK], [15, 12, 1, 1, INK], [16, 11, 1, 1, INK], [17, 12, 1, 1, INK], [7, 15, 2, 2, PINK], [16, 15, 2, 2, PINK], [10, 15, 5, 1, INK], [10, 20, 5, 1, INK], [9, 16, 1, 4, INK], [15, 16, 1, 4, INK], [10, 16, 5, 4, RED], [12, 17, 1, 2, INK]],
  },
  {
    name: "あっかんべー", say: "わらっちゃ ダメだよ",
    parts: [[8, 13, 3, 1, INK], [8, 12, 1, 1, INK], [10, 12, 1, 1, INK], [15, 10, 3, 1, INK], [15, 11, 3, 3, WHITE], [16, 11, 2, 2, INK], [14, 11, 1, 4, INK], [18, 11, 1, 4, INK], [15, 14, 3, 1, RED], [15, 15, 3, 1, INK], [8, 17, 10, 1, INK], [11, 18, 4, 2, PINK], [10, 18, 1, 2, INK], [15, 18, 1, 2, INK], [11, 20, 4, 1, INK], [12, 18, 1, 1, RED]],
  },
  {
    name: "ながーい 顔", say: "つよいね…！", cls: "is-long",
    parts: [[9, 10, 2, 2, INK], [15, 10, 2, 2, INK], [11, 14, 3, 1, INK], [10, 15, 1, 5, INK], [14, 15, 1, 5, INK], [11, 20, 3, 1, INK], [11, 15, 3, 5, RED]],
  },
  {
    name: "さかさまの 顔", say: "ぷ…ぷぷ…", cls: "is-flip",
    parts: [[8, 11, 3, 3, INK], [15, 11, 3, 3, INK], [9, 11, 1, 1, WHITE], [16, 11, 1, 1, WHITE], [7, 16, 11, 1, INK], [7, 17, 1, 2, INK], [17, 17, 1, 2, INK], [8, 19, 9, 1, INK], [8, 17, 9, 2, WHITE], [10, 17, 1, 2, SHADE], [13, 17, 1, 2, SHADE], [15, 17, 1, 2, SHADE]],
  },
];
/** ふきだした（まけた） */
const LAUGH: readonly R[] = [
  [7, 11, 1, 1, INK], [8, 12, 2, 1, INK], [7, 13, 1, 1, INK], [18, 11, 1, 1, INK], [16, 12, 2, 1, INK], [18, 13, 1, 1, INK],
  [5, 13, 2, 4, SKY], [18, 14, 2, 4, SKY], [8, 15, 10, 1, INK], [8, 16, 1, 3, INK], [17, 16, 1, 3, INK], [9, 19, 8, 1, INK], [9, 16, 8, 3, RED], [11, 18, 4, 1, PINK],
];
/** はなしちゃった（にやり） */
const GRIN: readonly R[] = [[8, 12, 3, 1, INK], [15, 12, 3, 1, INK], [9, 13, 2, 1, INK], [15, 13, 2, 1, INK], [9, 17, 1, 1, INK], [10, 18, 6, 1, INK], [16, 17, 1, 1, INK]];

const STEP_MS = 1000;
const randInt = (n: number) => Math.floor(Math.random() * n);
/** 顔の 順番（はじめは きまった 順。2 回めからは まぜる） */
function orderOf(times: number): number[] {
  const a = FACES.map((_, i) => i);
  if (times === 0) return a;
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

type View = { phase: "idle" | "hold" | "miss" | "win"; step: number; order: readonly number[] };
const FIRST: View = { phase: "idle", step: 0, order: FACES.map((_, i) => i) };

export function Niramekko() {
  const [v, setView] = useState<View>(FIRST);
  const holding = useRef(false);
  const times = useRef(0);
  const timer = useRef(0);
  const extra = useRef(0);

  const note = useCallback((n: number, kind: "chip" | "bell" | "box", at = 0, vol = 0.2) => {
    if (getSaved().sound) playNote({ n, kind, v: vol }, undefined, undefined, at);
  }, []);
  const stop = useCallback(() => {
    if (!holding.current) return;
    holding.current = false;
    window.clearTimeout(timer.current);
    setView((x) => ({ ...x, phase: "miss" }));
    note(-5, "chip");
  }, [note]);
  const win = useCallback(() => {
    holding.current = false;
    times.current++;
    window.clearTimeout(timer.current);
    setView((x) => ({ ...x, phase: "win", step: FACES.length }));
    [12, 9, 11, 7, 9, 4, 7, 12].forEach((n, i) => note(n, "box", i * 0.07, 0.3));
    window.clearTimeout(extra.current);
    extra.current = window.setTimeout(() => unlock("niramekko"), 800);
  }, [note]);
  const start = useCallback(() => {
    if (holding.current) return;
    holding.current = true;
    if (getSaved().sound) primeAudio();
    const order = orderOf(times.current);
    setView({ phase: "hold", step: 0, order });
    note(0, "chip");
    let step = 0;
    const next = () => {
      if (!holding.current) return;
      step++;
      if (step >= FACES.length) {
        win();
        return;
      }
      setView({ phase: "hold", step, order });
      note([0, 2, 4, 5, 7, 9, 11, 12][step] ?? 0, "chip");
      timer.current = window.setTimeout(next, STEP_MS);
    };
    timer.current = window.setTimeout(next, STEP_MS);
  }, [note, win]);

  useEffect(() => {
    // 画面が 見えなく なったら、はなした ことに
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    if (process.env.NODE_ENV !== "production") (window as unknown as { __muchuNiramekko?: unknown }).__muchuNiramekko = { win };
    const t = timer;
    const x = extra;
    const h = holding;
    return () => {
      document.removeEventListener("visibilitychange", hide);
      h.current = false;
      window.clearTimeout(t.current);
      window.clearTimeout(x.current);
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuNiramekko?: unknown }).__muchuNiramekko;
    };
  }, [stop, win]);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // つかめなくても、はなしたら 止まる
    }
    start();
  };
  const keyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) start();
  };
  const keyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") stop();
  };

  const face = FACES[v.order[Math.min(v.step, FACES.length - 1)] ?? 0];
  const parts = v.phase === "win" ? LAUGH : v.phase === "miss" ? GRIN : v.phase === "hold" ? face.parts : FACES[0].parts;
  const cls = v.phase === "win" ? "is-laugh" : v.phase === "hold" ? (face.cls ?? "") : "";
  const say =
    v.phase === "win" ? "ぷぷーっ！ まけちゃった〜！" : v.phase === "miss" ? "あっ、はなしちゃった！" : v.phase === "hold" ? face.say : "ねえ、にらめっこ しない？";
  const lit = v.phase === "win" ? FACES.length : v.phase === "hold" ? v.step + 1 : 0;

  return (
    <section className="gm-nira" aria-labelledby="gm-nira-h">
      <h2 id="gm-nira-h" className="gm-nira-h">
        <span className="keep">さいごまで 見てくれて</span> <span className="keep">ありがとう！</span>
      </h2>
      <p className="gm-nira-say" aria-hidden="true">
        {say}
      </p>
      <button
        type="button"
        className="gm-nira-btn"
        aria-label="しろと にらめっこ（8 秒、おしつづける）"
        onPointerDown={down}
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={keyDown}
        onKeyUp={keyUp}
        onBlur={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg viewBox="0 0 24 24" className={cls ? `gm-nira-face ${cls}` : "gm-nira-face"} aria-hidden="true" shapeRendering="crispEdges">
          {HEAD.map((r, i) => (
            <rect key={i} x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill={r[4]} />
          ))}
          {parts.map((r, i) => (
            <rect key={`p${i}`} x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill={r[4]} />
          ))}
        </svg>
      </button>
      <p className="gm-nira-dots" aria-hidden="true">
        {COLORS.map((c, i) => (
          <i key={c} style={i < lit ? { background: c } : undefined} />
        ))}
      </p>
      <p className="gm-nira-note" role="status">
        {v.phase === "win" ? (
          <>
            <span className="keep">あなたの かち！</span> <span className="keep">ひみつ「にらめっこ」を</span> <span className="keep">見つけたよ。</span>
          </>
        ) : v.phase === "miss" ? (
          <>
            <span className="keep">もう いちど、</span> <span className="keep">8{"\u00a0"}つの 丸が ぜんぶ ともるまで</span> <span className="keep">おさえてね。</span>
          </>
        ) : (
          <>
            <span className="keep">しろを ずーっと おさえてね。</span> <span className="keep">さきに わらったら まけ！</span>
          </>
        )}
      </p>
    </section>
  );
}
