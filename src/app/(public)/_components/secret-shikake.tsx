"use client";

/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：小さなかくれたしかけ 3 つ（ふだんは何も出さない）。
 * - コピーしろ（copy）：ページのことばを選んで「コピー」すると、しろも 1 人ずつ ふえて、画面の上に ならぶ（8 人まで。3 秒ほどで消える）
 * - くるん（yoko）：スマホを横向き（または たて向き）にすると、しろが画面の上のほうを でんぐり返し。パソコンでは、まどの形を たて長 ↔ 横長 に
 * - でんぱが ない！（denpa）：ネットが切れたら、しろが知らせる。つながったら「もどった！」
 * v0.46.0（2026-12-05 ユーザー「16 周目も足す」）：
 * - ルーペ（zoom）：画面を大きくする（スマホは指でひろげる＝1.6 倍より大きく・パソコンはブラウザの拡大で 1.45 倍より大きく）と、しろが「大きく見える！」
 * - よるの しろ（yoru）：画面をダークモードに切りかえると、しろが「よるに なったね」。明るくもどすと「おはよう！」（ひみつは、くらくしたとき）
 * 動きを減らす設定の人には、知らせと、ひみつだけ
 * 手元（next dev）だけ：window.__muchuShikake.copy() / .yoko() / .denpa() / .zoom() / .yoru(true)
 */
import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { playNote } from "./secret-sound";
import { emit, getSaved, unlock } from "./secret-store";
import "../secret-shikake.css";

const stamp = () => performance.now();
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];

/** コピーした しろを出しておく長さ */
const COPY_MS = 3400;
/** でんぐり返しの長さ */
const ROLL_MS = 2600;
/** 同じ知らせの間かく */
const GAP_MS = 15_000;

type Show = { k: "copy"; n: number; key: number } | { k: "roll"; key: number } | null;

export function SecretShikake() {
  const [show, setShow] = useState<Show>(null);

  useEffect(() => {
    let n = 0;
    let full = false;
    let key = 0;
    let hideT = 0;
    let rollAt = -Infinity;
    let denpaAt = -Infinity;
    let wasOff = false;
    const put = (s: Show, ms: number) => {
      setShow(s);
      window.clearTimeout(hideT);
      hideT = window.setTimeout(() => setShow(null), ms);
    };

    // コピー（選んだことばがあるときだけ。［送る］などでリンクを写すのは数えない）
    const copied = () => {
      n = Math.min(8, n + 1);
      // 知らせは、はじめと、8 人そろったときだけ（知らせが、ならんだ しろに かぶらないように）
      if (n === 1) emit({ type: "toast", title: "コピー しました", sub: "あれ？ しろも コピーされたみたい", color: COLORS[0] });
      if (n === 8 && !full) {
        full = true;
        emit({ type: "toast", title: "しろが 8\u00a0人に ふえました！", sub: "8\u00a0色、そろいました", color: COLORS[7] });
      }
      unlock("copy");
      if (getSaved().sound) for (let i = 0; i < n; i++) playNote({ n: i * 2, kind: "pop", v: 0.35 }, undefined, undefined, i * 0.07);
      if (!reduced()) put({ k: "copy", n, key: ++key }, COPY_MS);
    };
    const onCopy = () => {
      if ((window.getSelection()?.toString() ?? "").trim()) copied();
    };

    // 横むき・たてむき
    const mq = window.matchMedia("(orientation: landscape)");
    const rolled = (land: boolean) => {
      const now = stamp();
      if (now - rollAt < 1500) return;
      rollAt = now;
      emit({ type: "toast", title: "くるん！", sub: land ? "しろも いっしょに、横向きに なりました" : "しろも いっしょに、たて向きに なりました", color: "#7fd0f5" });
      unlock("yoko");
      if (getSaved().sound) [0, 4, 7, 4].forEach((x, i) => playNote({ n: x, kind: "chip", v: 0.3 }, undefined, undefined, i * 0.12));
      if (!reduced()) put({ k: "roll", key: ++key }, ROLL_MS);
    };
    // 開いてすぐの切りかわりと、高さだけの変わり（画面のキーボードが出た など）は、数えない
    const born = stamp();
    let lastW = window.innerWidth;
    const onTurn = (e: MediaQueryListEvent) => {
      const w = window.innerWidth;
      const turned = Math.abs(w - lastW) > 60;
      lastW = w;
      if (turned && stamp() - born > 2500 && document.visibilityState === "visible") rolled(e.matches);
    };

    // 電波
    const onOff = () => {
      wasOff = true;
      const now = stamp();
      if (now - denpaAt < GAP_MS) return;
      denpaAt = now;
      const ready = document.documentElement.dataset.hsLater === "done";
      emit({ type: "toast", title: "しろ「でんぱが なくなっちゃった！」", sub: ready ? "でも、このページは もう 読みこんであるから、あそべるよ" : "もどってくるまで、まっていてね", color: "#8a93ab" });
    };
    const onOn = () => {
      if (!wasOff) return;
      wasOff = false;
      emit({ type: "toast", title: "しろ「でんぱが もどった！」", sub: "おかえり、でんぱ。", color: "#5fbe85" });
      unlock("denpa");
    };

    // ルーペ：指でひろげた（visualViewport の scale）・ブラウザの拡大（devicePixelRatio が、開いたときより大きく）
    const dpr0 = window.devicePixelRatio || 1;
    let zoomAt = -Infinity;
    const zoomed = () => {
      const now = stamp();
      if (now - zoomAt < GAP_MS) return;
      zoomAt = now;
      emit({ type: "toast", title: "しろ「わあ、大きく 見える！」", sub: "ルーペで のぞいたみたい", color: "#3b5cc4" });
      unlock("zoom");
    };
    const vv = window.visualViewport;
    const onPinch = () => {
      if (vv && vv.scale >= 1.6) zoomed();
    };
    let dprMq: MediaQueryList | null = null;
    const watchDpr = () => {
      dprMq?.removeEventListener?.("change", onDpr);
      dprMq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      dprMq.addEventListener?.("change", onDpr);
    };
    function onDpr() {
      if ((window.devicePixelRatio || 1) / dpr0 >= 1.45) zoomed();
      watchDpr();
    }
    vv?.addEventListener("resize", onPinch);
    watchDpr();

    // よるの しろ：ダークモードに切りかえた
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    let darkAt = -Infinity;
    const onDark = (e: MediaQueryListEvent | { matches: boolean }) => {
      const now = stamp();
      if (now - darkAt < 3000 || document.visibilityState !== "visible") return;
      darkAt = now;
      if (e.matches) {
        emit({ type: "toast", title: "しろ「よるに なったね」", sub: "おやすみの じかんかな？", color: "#25398a" });
        unlock("yoru");
      } else emit({ type: "toast", title: "しろ「おはよう！」", sub: "あかるく なったね", color: "#f7d03a" });
    };
    dark.addEventListener?.("change", onDark);

    document.addEventListener("copy", onCopy);
    mq.addEventListener?.("change", onTurn);
    window.addEventListener("offline", onOff);
    window.addEventListener("online", onOn);
    const dev = process.env.NODE_ENV !== "production";
    const w = window as unknown as { __muchuShikake?: unknown };
    if (dev) {
      w.__muchuShikake = {
        copy: copied,
        yoko: (land = true) => rolled(land),
        denpa: () => {
          onOff();
          window.setTimeout(onOn, 1200);
        },
        zoom: zoomed,
        yoru: (on = true) => onDark({ matches: on }),
      };
    }
    return () => {
      window.clearTimeout(hideT);
      document.removeEventListener("copy", onCopy);
      vv?.removeEventListener("resize", onPinch);
      dprMq?.removeEventListener?.("change", onDpr);
      dark.removeEventListener?.("change", onDark);
      mq.removeEventListener?.("change", onTurn);
      window.removeEventListener("offline", onOff);
      window.removeEventListener("online", onOn);
      if (dev) delete w.__muchuShikake;
    };
  }, []);

  if (!show) return null;
  return createPortal(
    show.k === "copy" ? (
      <div key={show.key} className="hs-sk-copies" aria-hidden="true">
        {Array.from({ length: show.n }, (_, i) => (
          <span key={i} style={{ "--i": i, "--c": COLORS[i % 8] } as CSSProperties}>
            <Sprite name="shiro" size={44} />
          </span>
        ))}
      </div>
    ) : (
      <div key={show.key} className="hs-sk-roll" aria-hidden="true">
        <span>
          <Sprite name="shiro" size={64} />
        </span>
      </div>
    ),
    document.body,
  );
}
