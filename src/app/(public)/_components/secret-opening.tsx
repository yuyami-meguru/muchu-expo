"use client";

import { useLayoutEffect, useRef } from "react";
import { OPENING_COOKIE } from "@/lib/ops";

/*
 * ひみつのホームを開いたときの演出「白紙のページに、新しい物語が奏でられる。」
 * 2026-11-29 ユーザー「開いた瞬間は透明で、読み取ったらじわじわ広がっていくような今回の白紙に奏でていってるような演出をできないかな？」
 * （白いバンダナの掲示の「白紙のページに、新しい物語が奏でられる。」「同じ白から、それぞれの色へ。」から）
 *
 * はじめは白紙（白い紙が画面をおおう。サーバーが HTML に入れるので、開いた瞬間から白紙）。
 * 1 秒ほどで、白いバンダナの 8 色が紙のあちこちでじわじわにじんで広がり、にじんだ所から下のホームが見えてくる。
 * 色のふちからは音符が立ちのぼる。4 秒あまりで紙は消える。紙を押す・キーを押すと、すぐ消える。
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
// にじみの形（真円にしない）：中心のずれと大きさ（にじみの半径に対する割合）
const LOBES: [number, number, number][] = [
  [0, 0, 1],
  [0.09, -0.06, 0.84],
  [-0.08, 0.07, 0.88],
];
const NOTES = ["♪", "♫", "♪", "♬"];

const BLOOM_GAP = 150; // 色が出る間（ミリ秒）
const BLOOM_DUR = 1750; // 1 色がいっぱいに広がるまで（じわじわ）
const PAPER_FADE: [number, number] = [2150, 2750]; // 残った白が消える
const END = 2850;
const PHRASE_MIN = 1400; // 文を読めるように、色が出るまでの最短（紙が出てから）

// 同じ画面（同じ読みこみ）では 1 回だけ（戻る・進むで、もう一度出さない）
let playedHere = false;

const ease = (p: number) => 1 - (1 - p) ** 2.2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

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
    const size = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
      const R = Math.hypot(W, H) * 0.62;
      const out = skipAt < 0 ? 1 : clamp01(1 - (now - skipAt) / 260);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);

      // 紙（終わりに近づくと、残った白も消える）
      ctx.globalAlpha = Math.min(out, 1 - clamp01((t - PAPER_FADE[0]) / (PAPER_FADE[1] - PAPER_FADE[0])));
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, W, H);

      // にじんだ所は紙をぬいて、下のホームを見せる
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "destination-out";
      DYES.forEach((_, i) => {
        const p = clamp01((t - i * BLOOM_GAP) / BLOOM_DUR);
        if (p <= 0) return;
        const r0 = R * ease(p);
        for (const [dx, dy, k] of LOBES) {
          const x = SPOTS[i][0] * W + dx * r0;
          const y = SPOTS[i][1] * H + dy * r0;
          const r = r0 * k;
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, "rgba(0,0,0,1)");
          g.addColorStop(0.78, "rgba(0,0,0,1)");
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // にじみのふちに、その色（広がるほど薄く）
      ctx.globalCompositeOperation = "source-over";
      DYES.forEach((c, i) => {
        const p = clamp01((t - i * BLOOM_GAP) / BLOOM_DUR);
        if (p <= 0 || p >= 1) return;
        const r = R * ease(p);
        const x = SPOTS[i][0] * W;
        const y = SPOTS[i][1] * H;
        const a = 0.6 * (1 - p) ** 0.7 * out;
        const g = ctx.createRadialGradient(x, y, r * 0.62, x, y, r);
        g.addColorStop(0, rgba(c, 0));
        g.addColorStop(0.72, rgba(c, a));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });

      // 音符が立ちのぼる（にじみ 1 つに 2 つ）
      DYES.forEach((c, i) => {
        for (let k = 0; k < 2; k++) {
          const q = (t - i * BLOOM_GAP - 120 - k * 300) / 1300;
          if (q <= 0 || q >= 1) continue;
          const size = 20 + ((i * 5 + k * 7) % 12);
          ctx.globalAlpha = Math.sin(Math.PI * q) * out;
          ctx.fillStyle = c;
          ctx.font = `700 ${size}px "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif`;
          ctx.fillText(NOTES[(i + k) % NOTES.length], SPOTS[i][0] * W + (k ? 1 : -1) * (14 + ((i * 9) % 16)) * (0.4 + q), SPOTS[i][1] * H - 16 - 84 * ease(q));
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
