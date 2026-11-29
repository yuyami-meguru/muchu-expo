"use client";

import { useLayoutEffect, useRef } from "react";
import { OPENING_COOKIE } from "@/lib/ops";
import { makeWatercolor, type Drop } from "./secret-watercolor";

/*
 * ひみつのホームを開いたときの演出「白紙のページに、新しい物語が奏でられる。」
 * 2026-11-29 ユーザー「開いた瞬間は透明で、読み取ったらじわじわ広がっていくような今回の白紙に奏でていってるような演出をできないかな？」
 * （白いバンダナの掲示の「白紙のページに、新しい物語が奏でられる。」「同じ白から、それぞれの色へ。」から）
 *
 * はじめは白紙（白い紙が画面をおおう。サーバーが HTML に入れるので、開いた瞬間から白紙）。
 * 1 秒あまりで、白いバンダナの 8 色のしずくが紙のまわりから順に落ち、絵の具のようにじわじわにじんで広がる
 * （v0.30.1：ユーザー「もっとじわじわ絵の具とかが滲むような感じに作れない？」→ 絵は secret-watercolor.ts。ふちが指のようにのび、ふちは濃く、
 * 重なると色が混ざる）。にじんだ内側から紙が溶けて、下のホームが見えてくる。色のそばから音符が立ちのぼる。8 秒あまりで紙は消える。
 * 紙を押す・キーを押すと、すぐ消える。
 * 出すとき（page.tsx が決める）：館内の地図の QR から来たとき（?qr=）はいつも。ふつうに開いたときは、ブラウザを閉じるまでに 1 回だけ（クッキー）。
 * 動きを減らす設定の人には出さない。JavaScript が動かなくても、5 秒で消える（CSS の hs-open-fallback）。
 */

// 白いバンダナの 8 色（secret-parts.tsx の DYES と同じ色）。真ん中から明るい空色で始めて、順ににじませる
const DYES = ["#7fd0f5", "#f7d03a", "#ee82b4", "#5fbe85", "#f39a2b", "#8e7cf0", "#e2453c", "#3b5cc4"];
// 色がにじみはじめる場所（画面の幅・高さに対する割合）。紙じゅうに散らし、まわりから先に。
// 真ん中（文のある所）は最後にする（先ににじむと、消えかけの文と下のホームの字が重なって読みにくい）
const SPOTS: [number, number][] = [
  [0.18, 0.2],
  [0.84, 0.17],
  [0.12, 0.64],
  [0.88, 0.6],
  [0.33, 0.88],
  [0.72, 0.86],
  [0.56, 0.1],
  [0.5, 0.46],
];
const NOTES = ["♪", "♫", "♪", "♬"];

// ユーザー「演出はゆっくりでいいからね」：しずくは 1 つずつ間をあけて落とし、ゆっくりにじませる（全部で 8 秒あまり。押せばすぐ消える）
const DROP_GAP = 260; // しずくを落とす間（ミリ秒）
const GROW = 4600; // 1 色がいっぱいに広がるまで（はじめは速く、だんだんゆっくり＝じわじわ）
const PAPER_FADE: [number, number] = [5600, 6500]; // 残った紙が消える
const PIG_FADE: [number, number] = [6000, 7000]; // 残った絵の具が消える
const END = 7050;
const PHRASE_MIN = 1500; // 文を読めるように、色が出るまでの最短（紙が出てから）

// 同じ画面（同じ読みこみ）では 1 回だけ（戻る・進むで、もう一度出さない）
let playedHere = false;

const ease = (p: number) => 1 - (1 - p) ** 2.2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const fadeAt = (t: number, [a, b]: [number, number]) => 1 - clamp01((t - a) / (b - a));

export function SecretOpening({ fromQr }: { fromQr: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  // 絵が出る前に、出すかどうかを決めて、出すなら始める
  useLayoutEffect(() => {
    const el = ref.current;
    const cv = el?.querySelector("canvas");
    const ctx = cv?.getContext("2d");
    if (!el || !cv || !ctx) return;

    // 紙が出てからの時間（CSS の「4 秒で消える」の進み）
    const anim = el.getAnimations?.()[0];
    const age = typeof anim?.currentTime === "number" ? anim.currentTime : 0;
    const seen = new RegExp(`(?:^|;\\s*)${OPENING_COOKIE}=1`).test(document.cookie);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el.dataset.state === "done") return;
    // 開発中の React は効果を 2 回動かす（同じ紙で 2 回目なら、続けて動かす）
    const again = el.dataset.started === "1";
    if (!again && (playedHere || reduce || (seen && !fromQr) || age > 4400)) {
      el.dataset.state = "done";
      return;
    }
    el.dataset.started = "1";
    playedHere = true;
    document.cookie = `${OPENING_COOKIE}=1; path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    // ?qr= はアドレスから消す（読みこみ直しや共有で、QR の印が残らないように）
    const url = new URL(location.href);
    if (url.searchParams.has("qr")) {
      url.searchParams.delete("qr");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }

    const paper = getComputedStyle(el).getPropertyValue("--hs-paper").trim() || "#fbfaf6";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0;
    let H = 0;
    let paint: ReturnType<typeof makeWatercolor> | null = null;
    const size = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const drops: Drop[] = DYES.map((color, i) => ({ x: SPOTS[i][0] * W, y: SPOTS[i][1] * H, color, t0: i * DROP_GAP, seed: 11 + i * 97 }));
      paint = makeWatercolor(W, H, drops, paper);
    };
    size();
    window.addEventListener("resize", size);

    let raf = 0;
    let timer = 0;
    let start = -1;
    let skipAt = -1;
    const stop = () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("resize", size);
      window.removeEventListener("keydown", onSkip);
      el.removeEventListener("pointerdown", onSkip);
    };
    const finish = () => {
      stop();
      el.dataset.state = "done";
    };
    // 押したら、紙を 0.26 秒で消す（すぐに消すと、指を離したときの「押す」が下のリンクに当たるので、紙を残したまま薄くする）
    function onSkip() {
      if (skipAt >= 0) return;
      skipAt = performance.now();
      if (start < 0) {
        clearTimeout(timer);
        begin();
      }
    }
    window.addEventListener("keydown", onSkip);
    el.addEventListener("pointerdown", onSkip);

    const frame = (now: number) => {
      const t = now - start;
      const out = skipAt < 0 ? 1 : clamp01(1 - (now - skipAt) / 260);
      // 絵の具のにじみと、溶けていく紙
      const t0 = performance.now();
      paint?.render(ctx, t, GROW, Math.min(out, fadeAt(t, PAPER_FADE)), Math.min(out, fadeAt(t, PIG_FADE)));
      // 手元（next dev）だけ、1 こまを描くのにかかった時間を残す（重さを確かめるため）
      if (process.env.NODE_ENV !== "production") ((window as unknown as { __hsTimes?: number[] }).__hsTimes ??= []).push(performance.now() - t0);

      // 音符が立ちのぼる（しずく 1 つに 2 つ。ゆっくり）
      DYES.forEach((c, i) => {
        for (let k = 0; k < 2; k++) {
          const q = (t - i * DROP_GAP - 350 - k * 500) / 1800;
          if (q <= 0 || q >= 1) continue;
          const size = 20 + ((i * 5 + k * 7) % 12);
          ctx.globalAlpha = Math.sin(Math.PI * q) * out * 0.9;
          ctx.fillStyle = c;
          ctx.font = `700 ${size}px "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif`;
          ctx.fillText(NOTES[(i + k) % NOTES.length], SPOTS[i][0] * W + (k ? 1 : -1) * (18 + ((i * 9) % 16)) * (0.4 + q), SPOTS[i][1] * H - 20 - 90 * ease(q));
        }
      });
      ctx.globalAlpha = 1;

      if (t >= END || (skipAt >= 0 && now - skipAt > 280)) return finish();
      raf = requestAnimationFrame(frame);
    };

    // 文を読めるだけ待ってから、色を出す（紙は CSS で白いまま）
    function begin() {
      raf = requestAnimationFrame((now) => {
        start = now;
        frame(now);
        // 1 枚目を描いてから、紙をキャンバスにまかせる（白が切れ目なく続く）
        el!.dataset.state = "play";
      });
    }
    timer = window.setTimeout(begin, Math.max(0, PHRASE_MIN - age));
    // 画面を離れるとき（と、開発中の 2 回目の前）は止めるだけ（紙を消すのは、終わったときと押したとき）
    return stop;
  }, [fromQr]);

  return (
    <div ref={ref} className="hs-open" aria-hidden="true" suppressHydrationWarning>
      <canvas className="hs-open-cv" />
      <p className="hs-open-t">
        <span>白紙のページに、</span>
        <span>新しい物語が奏でられる。</span>
      </p>
    </div>
  );
}
