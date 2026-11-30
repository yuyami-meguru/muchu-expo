"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { OPENING_COOKIE, OPENING_EVERY_COOKIE, OPENING_LAST_COOKIE } from "@/lib/ops";
import { loadPattern } from "./opening/load";
import { isPatternId, patternOf, type PatternId } from "./opening/meta";
import type { Env, MakeScene, Scene } from "./opening/types";
import { audioReady, makeBus, scheduleNotes, type Bus } from "./secret-sound";
import { getSaved, markSeen, on, unlock } from "./secret-store";

/*
 * ひみつのホームの演出の舞台「白紙のページに、新しい物語が奏でられる。」
 * 2026-11-29 ユーザー「開いた瞬間は透明で、読み取ったらじわじわ広がっていくような今回の白紙に奏でていってるような演出をできないかな？」
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」→ v0.32.0 で、演出を 8 つ（opening/）にし、何回でも流せる舞台にした。
 *
 * 流れ：白紙（紙の色の画面）に文 → 演出（opening/<id>.ts の Scene を毎こま描く）→ 紙が消えて、下のホームが見える。
 * - 開いたとき（auto）：サーバーが HTML に白紙を入れるので、開いた瞬間から白紙。館内の地図の QR から来たとき（?qr=）はいつも、
 *   ふつうはブラウザを閉じるまでに 1 回（クッキー hs-opened）、［開くたびに演出を見る］の人（hs-every）は毎回。動きを減らす設定の人には出さない
 * - もう一度見る（one）・8 つつづけて（seq）：白紙の演出の部屋（secret-theater.tsx）のボタンから。押した人が見たいので、動きを減らす設定でも出す
 * - 押す・キーを押すと、すぐ消える（つづけてのときは次の演出へ。Esc・［とめる］で全部やめる）
 * - JavaScript が動かなくても、開いたときの白紙は 5 秒で消える（CSS の hs-open-fallback）
 */

/** バンダナの 8 色（ドレミファソラシドの順。secret-parts.tsx の DYES と同じ） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;

// 文を読めるように、演出が始まるまでの最短（紙が出てから）
const PHRASE_AUTO = 1500;
const PHRASE_ONE = 1300;
const PHRASE_NEXT = 900;
const FADE = 260; // 押したときに消える長さ

type Mode = "auto" | "one" | "seq";
type Run = {
  key: number;
  ids: PatternId[];
  i: number;
  mode: Mode;
  fromQr?: boolean;
  /** 送られたリンク（/?hs=<演出>）から来た */
  gift?: boolean;
  /** つづけてのとき、とちゅうで飛ばしていないか（白紙のマラソン） */
  clean: boolean;
  /** 手元（next dev）で確かめるときだけ：この時刻で絵を止める */
  freeze?: number;
};
type End = "end" | "skip" | "stop" | "none";

// 同じ画面（同じ読みこみ）では、開いたときの演出は 1 回だけ（戻る・進むで、もう一度出さない）
let playedHere = false;

const hasCookie = (name: string) => new RegExp(`(?:^|;\\s*)${name}=1`).test(document.cookie);

export function SecretStage({ auto }: { auto?: { id: PatternId; fromQr: boolean; gift?: boolean } }) {
  const [run, setRun] = useState<Run | null>(() => (auto ? { key: 0, ids: [auto.id], i: 0, mode: "auto", fromQr: auto.fromQr, gift: auto.gift, clean: true } : null));

  // ひみつ：館内の地図の QR から来た・朝 5〜7 時に開いた（演出を出さないとき＝動きを減らす設定でも）
  const fromQr = !!auto?.fromQr;
  useEffect(() => {
    if (fromQr) unlock("qr");
    const h = new Date().getHours();
    if (h >= 5 && h < 7) unlock("early");
  }, [fromQr]);

  // ［もう一度見る］など
  useEffect(
    () =>
      on((e) => {
        if (e.type !== "play" || !e.ids.length) return;
        setRun((r) => ({ key: (r?.key ?? 0) + 1, ids: e.ids, i: 0, mode: e.mode, clean: true }));
      }),
    [],
  );

  // 手元（next dev）だけ：?hsPlay=<演出>&hsAt=<ミリ秒> で、その演出をその時刻で止めて見る（撮って確かめるため）
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const q = new URLSearchParams(location.search);
    const id = q.get("hsPlay");
    if (!isPatternId(id)) return;
    const at = q.get("hsAt");
    const freeze = at !== null && at !== "" && Number.isFinite(Number(at)) ? Number(at) : undefined;
    const t = setTimeout(() => setRun({ key: 1000, ids: [id], i: 0, mode: "one", clean: true, freeze }), 0);
    return () => clearTimeout(t);
  }, []);

  // 終わったときの次（ひみつのノートに書くのは、状態を変える前に。状態を変える関数の中では書かない）
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  const done = useCallback((how: End) => {
    const r = runRef.current;
    if (!r) return;
    if (how === "end") unlock("full");
    if (how === "skip") unlock("skip");
    const more = r.mode === "seq" && (how === "end" || how === "skip") && r.i + 1 < r.ids.length;
    if (!more && r.mode === "seq" && how === "end" && r.clean && r.i + 1 >= r.ids.length) unlock("marathon");
    const next: Run | null = more ? { ...r, i: r.i + 1, clean: r.clean && how === "end" } : null;
    runRef.current = next;
    setRun(next);
  }, []);

  if (!run) return null;
  return <Overlay key={`${run.key}-${run.i}`} run={run} onDone={done} />;
}

function Overlay({ run, onDone }: { run: Run; onDone: (how: End) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  // 押したボタン（終わったら、ここに戻す。開発中に効果が 2 回動いても、はじめの 1 つを覚えておく）
  const backRef = useRef<HTMLElement | null>(null);
  const id = run.ids[run.i];
  const meta = patternOf(id);
  const auto = run.mode === "auto";

  useLayoutEffect(() => {
    const el = ref.current;
    const cv = el?.querySelector("canvas");
    const ctx = cv?.getContext("2d");
    if (!el || !cv || !ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // 紙が出てからの時間（開いたときだけ。CSS の「5 秒で消える」の進み）
    let age = 0;
    if (auto) {
      const anim = el.getAnimations?.()[0];
      age = typeof anim?.currentTime === "number" ? anim.currentTime : 0;
      const every = hasCookie(OPENING_EVERY_COOKIE);
      // 開発中の React は効果を 2 回動かす（同じ紙で 2 回目なら、続けて動かす）
      const always = every || !!run.gift;
      if (!started.current && ((playedHere && !always) || reduce || (hasCookie(OPENING_COOKIE) && !run.fromQr && !always) || age > 4400)) {
        onDone("none");
        return;
      }
    }
    started.current = true;
    playedHere = true;
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${OPENING_COOKIE}=1; path=/; SameSite=Lax${secure}`;
    // ?qr=・?hs= はアドレスから消す（読みこみ直しや共有で、QR・送られたリンクの印が残らないように）
    const url = new URL(location.href);
    if (url.searchParams.has("qr") || url.searchParams.has("hs")) {
      url.searchParams.delete("qr");
      url.searchParams.delete("hs");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    // 押したボタンに、あとで戻す（キーボードで使う人のため）
    if (!auto && !backRef.current) backRef.current = document.activeElement as HTMLElement | null;
    const back = backRef.current;
    if (!auto) el.querySelector<HTMLElement>(".hs-open-x")?.focus({ preventScroll: true });

    const cs = getComputedStyle(el);
    const env: Env = {
      paper: cs.getPropertyValue("--hs-paper").trim() || "#fbfaf6",
      dyes: DYES,
      seed: (run.key * 31 + run.i * 7) % 997,
      font: cs.fontFamily || "system-ui, sans-serif",
      pixelFont: getComputedStyle(el.querySelector(".hs-open-t") ?? el).fontFamily || cs.fontFamily,
    };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0;
    let H = 0;
    let make: MakeScene | null = null;
    let scene: Scene | null = null;
    let raf = 0;
    let timer = 0;
    let fadeTimer = 0;
    let start = -1;
    let phraseOk = false;
    let dead = false;
    let ending = false;
    let bus: Bus | null = null;
    // はやさ（白紙の演出の部屋で選ぶ。開いたときの演出は、いつもふつう）
    const speed = auto ? 1 : getSaved().speed || 1;

    const size = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (make && start >= 0) {
        try {
          scene = make(W, H, env);
          if (run.freeze !== undefined) scene.render(ctx, run.freeze);
        } catch (err) {
          console.error("演出を作り直せませんでした", id, err);
          fadeOut("none");
        }
      }
    };
    size();
    window.addEventListener("resize", size);

    const stop = () => {
      dead = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearTimeout(fadeTimer);
      window.removeEventListener("resize", size);
      window.removeEventListener("keydown", onKey);
      el.removeEventListener("pointerdown", onPointer);
      bus?.stop();
      bus = null;
    };
    const finish = (how: End) => {
      if (dead) return;
      stop();
      if (back && document.contains(back)) back.focus({ preventScroll: true });
      onDone(how);
    };
    // 押したら、紙ごと 0.26 秒で薄く消す（すぐに消すと、指を離したときの「押す」が下のリンクに当たる）
    const fadeOut = (how: End) => {
      if (ending) return;
      ending = true;
      bus?.stop();
      bus = null;
      el.style.transition = `opacity ${FADE}ms ease`;
      el.style.opacity = "0";
      fadeTimer = window.setTimeout(() => finish(how), FADE + 20);
    };
    function onPointer(e: PointerEvent) {
      if ((e.target as Element | null)?.closest(".hs-open-x")) return;
      fadeOut("skip");
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") fadeOut(run.mode === "seq" ? "stop" : "skip");
      else if (e.key === "Tab") return;
      else if (!(e.target as Element | null)?.closest?.(".hs-open-x")) fadeOut("skip");
    }
    window.addEventListener("keydown", onKey);
    el.addEventListener("pointerdown", onPointer);
    el.querySelector(".hs-open-x")?.addEventListener("click", () => fadeOut("stop"));

    const frame = (now: number) => {
      if (dead || !scene) return;
      const t = run.freeze ?? (now - start) * speed;
      const t0 = performance.now();
      try {
        scene.render(ctx, t);
      } catch (err) {
        // 演出のまちがいで止まっても、白紙を残さない（すぐ消して、下のホームを見せる）
        console.error("演出を描けませんでした", id, err);
        return fadeOut("none");
      }
      // 手元（next dev）だけ、1 こまを描くのにかかった時間を残す（重さを確かめるため）
      if (process.env.NODE_ENV !== "production") ((window as unknown as { __hsTimes?: number[] }).__hsTimes ??= []).push(performance.now() - t0);
      if (run.freeze !== undefined) return;
      if (t >= scene.end) return finish("end");
      raf = requestAnimationFrame(frame);
    };

    // 文を読めるだけ待って、演出の中身も読みこめたら、始める（紙は CSS で白いまま）
    const tryBegin = () => {
      if (dead || ending || start >= 0 || !phraseOk || !make) return;
      // 開いたとき：演出の中身の読みこみが遅れて、白紙がもう消えかけていたら（CSS の「5 秒で消える」）、出さない
      // （ホームが見えたあとに、急に演出が始まらないように）
      if (auto) {
        const a = el.getAnimations?.()[0];
        if (a && typeof a.currentTime === "number" && a.currentTime > 4400) return finish("none");
      }
      const mk = make;
      raf = requestAnimationFrame((now) => {
        if (dead) return;
        start = now;
        try {
          scene = mk(W, H, env);
        } catch (err) {
          console.error("演出を作れませんでした", id, err);
          return fadeOut("none");
        }
        markSeen(id);
        // 音（「音を出す」にした人だけ。押して始めたときか、前に押して音の用意ができているとき）
        if (getSaved().sound && audioReady()) {
          bus = makeBus();
          scheduleNotes(scene.notes, bus, run.freeze ?? 0, speed);
          unlock("sound");
        }
        frame(now);
        // 1 枚目を描いてから、紙をキャンバスにまかせる（白が切れ目なく続く）
        el.dataset.state = "play";
      });
    };
    loadPattern(id).then(
      (m) => {
        make = m;
        tryBegin();
      },
      () => fadeOut("none"),
    );
    document.cookie = `${OPENING_LAST_COOKIE}=${id}; path=/; max-age=31536000; SameSite=Lax${secure}`;
    const wait = run.freeze !== undefined ? 0 : auto ? Math.max(0, PHRASE_AUTO - age) : run.mode === "seq" && run.i > 0 ? PHRASE_NEXT : PHRASE_ONE;
    timer = window.setTimeout(() => {
      phraseOk = true;
      tryBegin();
    }, wait);
    // 画面を離れるとき（と、開発中の 2 回目の前）は止めるだけ
    return stop;
  }, [run, auto, id, onDone]);

  const n = run.ids.length;
  return (
    <div
      ref={ref}
      className={auto ? "hs-open" : "hs-open hs-open--again"}
      data-pattern={id}
      {...(auto ? { "aria-hidden": true } : { role: "dialog", "aria-modal": true, "aria-label": `演出「${meta.name}」（押すと${run.mode === "seq" ? "次へ" : "終わります"}）` })}
      suppressHydrationWarning
    >
      <canvas className="hs-open-cv" />
      {run.mode === "seq" && run.i > 0 ? (
        <p className="hs-open-t hs-open-t--name">
          <span className="hs-open-no">
            {run.i + 1} / {n}
          </span>
          <span>{meta.name}</span>
        </p>
      ) : (
        <p className="hs-open-t">
          <span>白紙のページに、</span>
          <span>新しい物語が奏でられる。</span>
          {!auto && <small className="hs-open-name">{run.mode === "seq" ? `1 / ${n}　${meta.name}` : meta.name}</small>}
          {auto && run.gift && <small className="hs-open-name">{`届いた演出「${meta.name}」`}</small>}
        </p>
      )}
      {!auto && (
        <button type="button" className="hs-open-x">
          {run.mode === "seq" ? "とめる" : "とじる"}
        </button>
      )}
    </div>
  );
}
