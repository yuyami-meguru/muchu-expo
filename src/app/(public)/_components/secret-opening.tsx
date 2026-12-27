"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { OPENING_COOKIE, OPENING_EVERY_COOKIE, OPENING_LAST_COOKIE } from "@/lib/ops";
import { NY_SEEN_COOKIE } from "@/lib/oshogatsu";
import { loadPattern } from "./opening/load";
import { isPatternId, patternOf, type PatternId } from "./opening/meta";
import type { Env, MakeScene, Scene } from "./opening/types";
import { SCALE } from "./opening/util";
import { audioReady, makeBus, playNote, scheduleNotes, type Bus } from "./secret-sound";
import { CARD_MESSAGES } from "./secret-card-data";
import { emit, getSaved, markSeen, on, primeAudio, recordVisit, syncEveryCookie, track, unlock } from "./secret-store";
import { countUp } from "./secret-together";

/*
 * ひみつのホームの演出の舞台「白紙のページに、新しい物語が奏でられる。」
 * 2026-11-29 ユーザー「開いた瞬間は透明で、読み取ったらじわじわ広がっていくような今回の白紙に奏でていってるような演出をできないかな？」
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」→ v0.32.0 で、演出を 8 つ（opening/）にし、何回でも流せる舞台にした。
 *
 * 流れ：白紙（紙の色の画面）に文 → 演出（opening/<id>.ts の Scene を毎こま描く）→ 紙が消えて、下のホームが見える。
 * - 開いたとき（auto）：サーバーが HTML に白紙を入れるので、開いた瞬間から白紙。館内の地図の QR から来たとき（?qr=）・送られたリンク（?hs=）はいつも、
 *   ふつうはブラウザを閉じるまでに 1 回（クッキー hs-opened）、［開くたびに演出を見る］の人（hs-every）は毎回。動きを減らす設定の人には出さない
 * - もう一度見る（one）・8 つつづけて（seq）：白紙の演出の部屋（secret-theater.tsx）のボタンから。押した人が見たいので、動きを減らす設定でも出す
 * - 押す・キーを押すと、すぐ消える（つづけてのときは次の演出へ。Esc・［とめる］で全部やめる）
 * - JavaScript が動かなくても、開いたときの白紙は 5 秒で消える（CSS の hs-open-fallback）
 * v0.32.2（見直しで見つけた所）：描けない・読みこめないときも白紙を残さない（6 秒の見張り）、タブを隠したら音を止めて「さいごまで」にしない、
 * 指を離すまで白紙を残す（下のリンクに当たらない）、Shift などのキーだけでは飛ばさない、Tab は［とじる］から出さない、
 * 画面の大きさが変わったときの作り直しは間をあけて（スマホのアドレスバーくらいの小さな変化は作り直さない）、終わったらキャンバスのメモリを返す
 */

/** バンダナの 8 色（ドレミファソラシドの順。secret-parts.tsx の DYES と同じ） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;

// 文を読めるように、演出が始まるまでの最短（紙が出てから）
const PHRASE_AUTO = 1500;
const PHRASE_ONE = 1300;
const PHRASE_NEXT = 900;
const FADE = 260; // 押したときに消える長さ
const WATCHDOG = 6000; // これだけたっても始まらなければ、白紙を消す（読みこめない・描けないとき）
const RESIZE_WAIT = 200; // 画面の大きさが変わってから、作り直すまで

type Mode = "auto" | "one" | "seq" | "jam";
/** いっしょに奏でるで、押した所に出る光（t0 は出た時刻） */
type Spark = { x: number; y: number; t0: number; c: string };
const SPARK_MS = 900;
const JAM_GOAL = 20; // ひみつ「いっしょに奏でる」になる押した数
type Run = {
  key: number;
  ids: PatternId[];
  i: number;
  mode: Mode;
  fromQr?: boolean;
  /** 送られたリンク（/?hs=<演出>）から来た */
  gift?: boolean;
  /** v0.54.0：お正月に はじめて 開いた（その 年。見本は "try"＝おぼえない）。「もう見た」のしるしが あっても 出す */
  ny?: number | "try";
  /** 白紙のメッセージカードのことば（secret-card-data.ts の番号。白紙に、いつもの文の代わりに出す） */
  msg?: number;
  /** つづけてのとき、とちゅうで飛ばしていないか（白紙のマラソン） */
  clean: boolean;
  /** 手元（next dev）で確かめるときだけ：この時刻で絵を止める */
  freeze?: number;
};
/** end：さいごまで見た・late：終わったが、とちゅうでタブを隠していた・skip：押して飛ばした・stop：全部やめた・none：出さなかった */
type End = "end" | "late" | "skip" | "stop" | "none";

// 同じ画面（同じ読みこみ）では、開いたときの演出は 1 回だけ（戻る・進むで、もう一度出さない）
let playedHere = false;
// 流した回数の通し番号（形を決める種に使う。もう一度見るたびに、少しずつちがう絵になる）
let playNo = 0;

const hasCookie = (name: string) => new RegExp(`(?:^|;\\s*)${name}=1`).test(document.cookie);
/** 押したものとして数えないキー（Shift・⌘ などだけ。アプリの切りかえやスクショの操作） */
const MODIFIERS = new Set(["Shift", "Meta", "Control", "Alt", "AltGraph", "CapsLock", "Fn", "OS", "Hyper", "Super"]);

export function SecretStage({ auto }: { auto?: { id: PatternId; fromQr: boolean; gift?: boolean; msg?: number; ny?: number | "try" } }) {
  const [run, setRun] = useState<Run | null>(() =>
    auto ? { key: 0, ids: [auto.id], i: 0, mode: "auto", fromQr: auto.fromQr, gift: auto.gift, msg: auto.msg, ny: auto.ny, clean: true } : null,
  );

  // ひみつ：館内の地図の QR から来た・朝 5〜7 時に開いた（演出を出さないとき＝動きを減らす設定でも）。
  // 知らせ（secret-toast.tsx）が聞く準備をしてから送る。［開くたびに］のクッキーも書き直す（Safari は 7 日で消すため）
  const fromQr = !!auto?.fromQr;
  const cardMsg = auto?.msg;
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (fromQr) unlock("qr");
      const h = new Date().getHours();
      if (h >= 5 && h < 7) unlock("early");
      syncEveryCookie(OPENING_EVERY_COOKIE);
      recordVisit();
      // 届いたメッセージカード：ことばを知らせにも出す（動きを減らす設定で白紙を出さない人・読み上げの人にも届くように）
      if (cardMsg !== undefined && CARD_MESSAGES[cardMsg]) {
        unlock("card");
        emit({ type: "toast", title: `メッセージカード「${CARD_MESSAGES[cardMsg]}」`, sub: "だれかから届きました" });
      }
    }, 0);
    return () => clearTimeout(t);
  }, [fromQr, cardMsg]);

  // ［もう一度見る］など
  useEffect(
    () =>
      on((e) => {
        if (e.type !== "play" || !e.ids.length) return;
        setRun({ key: ++playNo, ids: e.ids, i: 0, mode: e.mode, clean: true, msg: e.msg });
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
    const go = how === "end" || how === "late" || how === "skip";
    const more = r.mode === "seq" && go && r.i + 1 < r.ids.length;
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
    if (!el) return;
    // ?qr=・?hs=・?m= はアドレスから消す（読みこみ直しや共有で、QR・送られたリンクの印が残らないように。演出を出さないときも）
    const url = new URL(location.href);
    if (url.searchParams.has("qr") || url.searchParams.has("hs") || url.searchParams.has("m")) {
      url.searchParams.delete("qr");
      url.searchParams.delete("hs");
      url.searchParams.delete("m");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    const cv = el.querySelector("canvas");
    const ctx = cv?.getContext("2d");
    // 描けない（メモリが足りないなど）ときは、白紙を残さない
    if (!cv || !ctx) {
      onDone("none");
      return;
    }
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // 紙が出てからの時間（開いたときだけ。CSS の「5 秒で消える」の進み）
    let age = 0;
    if (auto) {
      const anim = el.getAnimations?.()[0];
      age = typeof anim?.currentTime === "number" ? anim.currentTime : 0;
      const every = hasCookie(OPENING_EVERY_COOKIE);
      // 開発中の React は効果を 2 回動かす（同じ紙で 2 回目なら、続けて動かす）
      // 送られたリンクは「もう見た」のクッキーがあっても出す。ただし同じ読みこみの中（戻る・進む）では、もう出さない
      // （v0.35.0 の見直し：戻るたびに、届いたカードがまた出ていた）
      const always = every || !!run.gift || !!run.ny;
      if (!started.current && ((playedHere && !every) || reduce || (hasCookie(OPENING_COOKIE) && !run.fromQr && !always) || age > 4400)) {
        onDone("none");
        return;
      }
    }
    started.current = true;
    playedHere = true;
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${OPENING_COOKIE}=1; path=/; SameSite=Lax${secure}`;
    // お正月の 演出は 1 年に 1 回（流れはじめたら おぼえる）
    if (typeof run.ny === "number") document.cookie = `${NY_SEEN_COOKIE}=${run.ny}; path=/; max-age=2592000; SameSite=Lax${secure}`;
    // 押したボタンに、あとで戻す（キーボードで使う人のため）
    if (!auto && !backRef.current) backRef.current = document.activeElement as HTMLElement | null;
    const back = backRef.current;
    const closeBtn = el.querySelector<HTMLElement>(".hs-open-x");
    if (!auto) closeBtn?.focus({ preventScroll: true });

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
    let resizeTimer = 0;
    let start = -1;
    let phraseOk = false;
    let dead = false;
    let ending = false;
    let bus: Bus | null = null;
    // とちゅうでタブを隠した（「さいごまで」にしない）
    let hidden = false;
    // 押している指・マウス（離すまで白紙を残す）と、離したら終える終わり方
    let held = false;
    let afterRelease: End | null = null;
    // はやさ（白紙の演出の部屋で選ぶ。開いたときの演出は、いつもふつう）
    const speed = auto ? 1 : getSaved().speed || 1;
    // いっしょに奏でる（v0.33.0）：押した所に光が広がって、その場所の高さの音が鳴る（左ほど低い。8 色＝ドレミファソラシド）。押しても終わらない
    const jam = run.mode === "jam";
    const sparks: Spark[] = [];
    let jamTaps = 0;
    const jamHit = (x: number, y: number) => {
      // 演出が始まる前（文が出ているあいだ）は、光も音も出さない（光が描かれないため）
      if (start < 0) return;
      const k = Math.max(0, Math.min(7, Math.floor((x / Math.max(1, W)) * 8)));
      sparks.push({ x, y, t0: performance.now(), c: DYES[k] });
      if (sparks.length > 40) sparks.shift();
      if (getSaved().sound) playNote({ n: SCALE[k] + (y < H / 2 ? 12 : 0), kind: "box", v: 0.55 });
      if (++jamTaps >= JAM_GOAL) unlock("jam");
      track("jam");
    };
    const drawSparks = (now: number) => {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        const p = (now - s.t0) / SPARK_MS;
        if (p >= 1) {
          sparks.splice(i, 1);
          continue;
        }
        const e = 1 - (1 - p) ** 3;
        const r = 10 + e * Math.min(W, H) * 0.16;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.strokeStyle = s.c;
        ctx.lineWidth = 4 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.stroke();
        // まん中に、4 つの角の光（ドット絵の光の形）
        ctx.fillStyle = s.c;
        const a = 6 + 10 * (1 - p);
        ctx.fillRect(s.x - a / 6, s.y - a, a / 3, a * 2);
        ctx.fillRect(s.x - a, s.y - a / 6, a * 2, a / 3);
        ctx.restore();
      }
    };

    const setSize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    setSize();
    const remake = () => {
      if (!make || start < 0) return;
      try {
        scene?.dispose?.();
        scene = make(W, H, env);
        if (run.freeze !== undefined) scene.render(ctx, run.freeze);
      } catch (err) {
        console.error("演出を作り直せませんでした", id, err);
        fadeOut("none");
      }
    };
    // 大きさが変わったら、少し待ってから作り直す（ドラッグのあいだ何度も作らない）。
    // スマホのアドレスバーが出たり消えたりするくらいの、高さだけの小さな変化は、作り直さない（絵が少しのびるだけ）
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (w === W && Math.abs(h - H) < 140) return;
        setSize();
        remake();
      }, RESIZE_WAIT);
    };
    window.addEventListener("resize", onResize);

    const stop = () => {
      dead = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearTimeout(fadeTimer);
      clearTimeout(resizeTimer);
      clearTimeout(watchdog);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
      document.removeEventListener("visibilitychange", onVisibility);
      el.removeEventListener("pointerdown", onPointer);
      bus?.stop();
      bus = null;
      // キャンバスのメモリを返す（iPhone は全部のキャンバスの合計に上限がある）
      try {
        scene?.dispose?.();
      } catch {
        /* 片付けに失敗しても、先へ */
      }
      scene = null;
    };
    const finish = (how: End) => {
      if (dead) return;
      stop();
      cv.width = 0;
      cv.height = 0;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
      onDone(how);
    };
    // 押したら、紙ごと 0.26 秒で薄く消す。指を離すまでは白紙を残す（すぐに消すと、指を離したときの「押す」が下のリンクに当たる）
    const fadeOut = (how: End) => {
      if (ending) return;
      ending = true;
      bus?.stop();
      bus = null;
      el.style.transition = `opacity ${FADE}ms ease`;
      el.style.opacity = "0";
      fadeTimer = window.setTimeout(() => {
        if (held) {
          afterRelease = how;
          // 離したことが分からないときのため、2 秒で終える
          fadeTimer = window.setTimeout(() => finish(how), 2000);
          return;
        }
        finish(how);
      }, FADE + 20);
    };
    function onPointer(e: PointerEvent) {
      if ((e.target as Element | null)?.closest(".hs-open-x")) return;
      if (jam) {
        primeAudio();
        jamHit(e.clientX, e.clientY);
        return;
      }
      held = true;
      fadeOut("skip");
    }
    function onRelease() {
      held = false;
      if (afterRelease) {
        const how = afterRelease;
        afterRelease = null;
        clearTimeout(fadeTimer);
        // 離した「押す」が、消えたあとの下の画面に届かないよう、ひと呼吸おく
        fadeTimer = window.setTimeout(() => finish(how), 60);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (MODIFIERS.has(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") return fadeOut(run.mode === "seq" || jam ? "stop" : "skip");
      if (e.key === "Tab") {
        // もう一度見るときは、押せるのは［とじる］だけ（白紙の下の画面へ出ない）。開いたときの演出は、Tab で終える
        if (auto) return fadeOut("skip");
        e.preventDefault();
        closeBtn?.focus({ preventScroll: true });
        return;
      }
      const onClose = !!(e.target as Element | null)?.closest?.(".hs-open-x");
      // いっしょに奏でる：キーを押すと、どこかに光（キーボードでも遊べる）。［とじる］の上の Enter・スペースは、とじる
      if (jam) {
        if (onClose && (e.key === "Enter" || e.key === " ")) return;
        if (e.key.length === 1 || e.key === "Enter") {
          e.preventDefault();
          primeAudio();
          jamHit(W * (0.1 + 0.8 * Math.random()), H * (0.15 + 0.7 * Math.random()));
        }
        return;
      }
      if (onClose) return;
      fadeOut("skip");
    }
    // タブを隠したら、音を止めて、「さいごまで」にしない（戻ったときに、もう終わっていることがある）
    function onVisibility() {
      if (document.visibilityState !== "hidden") return;
      hidden = true;
      bus?.stop();
      bus = null;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerup", onRelease);
    window.addEventListener("pointercancel", onRelease);
    document.addEventListener("visibilitychange", onVisibility);
    el.addEventListener("pointerdown", onPointer);
    closeBtn?.addEventListener("click", () => fadeOut("stop"));
    // 見張り：6 秒たっても始まらなければ（読みこめない・描けない）、白紙を消す
    const watchdog = window.setTimeout(() => {
      if (start < 0 && run.freeze === undefined) fadeOut("none");
    }, WATCHDOG + (auto ? 0 : PHRASE_ONE));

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
      if (sparks.length) drawSparks(now);
      // 手元（next dev）だけ、1 こまを描くのにかかった時間を残す（重さを確かめるため）
      if (process.env.NODE_ENV !== "production") ((window as unknown as { __hsTimes?: number[] }).__hsTimes ??= []).push(performance.now() - t0);
      if (run.freeze !== undefined) return;
      if (t >= scene.end) {
        // 押して消えかけているときは、そちらの終わり方（飛ばした）のまま
        if (!ending) finish(hidden ? "late" : "end");
        return;
      }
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
        clearTimeout(watchdog);
        try {
          scene = mk(W, H, env);
        } catch (err) {
          console.error("演出を作れませんでした", id, err);
          return fadeOut("none");
        }
        markSeen(id);
        countUp("plays");
        // 音（「音を出す」にした人だけ。押して始めたときか、前に押して音の用意ができているとき）
        if (getSaved().sound && audioReady() && document.visibilityState !== "hidden") {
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
    // メッセージカードは、ことばを読めるように長めに見せる
    const msgWait = run.msg !== undefined ? 1100 : 0;
    const wait = run.freeze !== undefined ? 0 : (auto ? Math.max(0, PHRASE_AUTO - age) : run.mode === "seq" && run.i > 0 ? PHRASE_NEXT : PHRASE_ONE) + msgWait;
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
      {...(auto
        ? { "aria-hidden": true }
        : {
            role: "dialog",
            "aria-modal": true,
            "aria-label": run.mode === "jam" ? `いっしょに奏でる「${meta.name}」（押すと光と音。［とじる］で終わります）` : `演出「${meta.name}」（押すと${run.mode === "seq" ? "次へ" : "終わります"}）`,
          })}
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
      ) : run.msg !== undefined && CARD_MESSAGES[run.msg] ? (
        <p className="hs-open-t hs-open-t--card">
          <small className="hs-open-name">{auto ? "メッセージカードが届きました" : "メッセージカード（ためしに見ています）"}</small>
          <span className="hs-open-msg">{CARD_MESSAGES[run.msg]}</span>
        </p>
      ) : (
        <p className="hs-open-t">
          <span>白紙のページに、</span>
          <span>{run.ny ? "新しい一年が奏でられる。" : "新しい物語が奏でられる。"}</span>
          {!auto && <small className="hs-open-name">{run.mode === "seq" ? `1 / ${n}　${meta.name}` : meta.name}</small>}
          {auto && run.gift && <small className="hs-open-name">{`届いた演出「${meta.name}」`}</small>}
          {auto && !!run.ny && <small className="hs-open-name">{`お正月の演出「${meta.name}」`}</small>}
        </p>
      )}
      {run.mode === "jam" && (
        <p className="hs-open-jam" aria-hidden="true">
          押すと、光と音が出ます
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
