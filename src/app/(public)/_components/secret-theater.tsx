"use client";

import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { OPENING_EVERY_COOKIE } from "@/lib/ops";
import { loadPattern } from "./opening/load";
import { EXTRA_PATTERNS, PATTERNS, PUBLIC_PATTERNS, ROTATION, pickPattern, type PatternMeta } from "./opening/meta";
import type { Env } from "./opening/types";
import { SECRET_TOTAL, UNLOCK_AT } from "./secret-found";
import { emit, foundCount, ninthOpen, requestPlay, setEvery, setSound, update, useSaved } from "./secret-store";

/*
 * 白紙の演出の部屋（ひみつのホーム）。開いたときの演出を、何回でも・選んで・つづけて見られる。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」
 * - カード：演出ごとの小さな見本（とちゅうの 1 こま）・名前・ひとこと・見た回数。押すとその演出を見る
 * - ［おまかせで見る］（前と同じものは選ばない）・［8 つつづけて見る］・［音を出す］・［開くたびに演出を見る］
 * - ひみつのノートを UNLOCK_AT こうめると、9 つ目（ありがとう）のカードが出る
 */

/** カードの見本の下に描く「ホーム」の白い四角（場所と大きさは、見本の幅・高さに対する割合） */
const HOME_BOXES = [
  [0.08, 0.16, 0.5, 0.14],
  [0.08, 0.38, 0.84, 0.2],
  [0.08, 0.66, 0.4, 0.2],
  [0.52, 0.66, 0.4, 0.2],
];
const SPEEDS: [number, string][] = [
  [0.6, "ゆっくり"],
  [1, "ふつう"],
  [1.6, "はやい"],
];
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
let lastPick: string | undefined;

/**
 * 演出をリンクで送る（v0.32.1）。リンク（/?hs=<演出>）を開いた人は、ホームを開いたときに、その演出から始まる。
 * スマホなどは「共有」から、できなければリンクを写す
 */
async function sendPattern(p: PatternMeta) {
  const url = `${location.origin}/?hs=${p.id}`;
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
  if (nav.share) {
    try {
      await nav.share({ title: `白紙の演出「${p.name}」`, text: "エンカレ夢中万博のひみつのホームの演出です。開くと、この演出から始まります", url });
      return;
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return; // 送るのをやめたとき
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    emit({ type: "toast", title: `「${p.name}」のリンクをコピーしました`, sub: "開くと、この演出から始まります" });
  } catch {
    window.prompt("このリンクを送ってください", url);
  }
}

/** 音を出す・出さない（白いバンダナの所でも使う） */
export function SoundSwitch({ className = "" }: { className?: string }) {
  const { sound } = useSaved();
  return (
    <button type="button" className={`hm-btn hs-sound ${className}`} aria-pressed={sound} onClick={() => setSound(!sound)}>
      <span aria-hidden="true" className="hs-sound-i">
        {sound ? "♪" : "×"}
      </span>
      {sound ? "音を出す：オン" : "音を出す：オフ"}
    </button>
  );
}

export function SecretTheater() {
  const saved = useSaved();
  const open9 = ninthOpen(saved);
  // 8 つ（と、開いていれば 9 つ目）。おまけの演出は、下に別にならべる（v0.39.0）
  const list = PATTERNS.filter((p) => !p.extra && (open9 || !p.secret));
  const found = foundCount(saved);

  const random = () => {
    const id = pickPattern(lastPick, Math.random(), open9 ? PATTERNS : ROTATION);
    lastPick = id;
    requestPlay([id]);
  };

  return (
    <section className="hm-sec hm-sec--alt hs-th" aria-labelledby="hs-th-h">
      <div className="hm-wrap">
        <h2 id="hs-th-h" className="hm-h2 px-title">
          白紙の演出
        </h2>
        <p className="hm-lead">
          <span className="keep">このページを開いたときの演出は、</span>
          <span className="keep">ぜんぶで 8 つ。</span>
          <span className="keep">押すと、何回でも見られます。</span>
          <span className="keep">いちばん下に、</span>
          <span className="keep">おまけの演出も 28 こ。</span>
        </p>
        <div className="hs-th-bar">
          <button type="button" className="hm-btn hm-btn--main" onClick={random}>
            おまかせで見る
          </button>
          <button type="button" className="hm-btn" onClick={() => requestPlay(PUBLIC_PATTERNS.map((p) => p.id), "seq")}>
            8 つつづけて見る
          </button>
          {/* v0.33.0：いっしょに奏でる（演出を見ながら押すと、押した所に光と音） */}
          <button
            type="button"
            className="hm-btn hs-jam-btn"
            onClick={() => {
              const id = pickPattern(lastPick, Math.random(), open9 ? PATTERNS : ROTATION);
              lastPick = id;
              requestPlay([id], "jam");
            }}
          >
            いっしょに奏でる
          </button>
          <SoundSwitch />
        </div>
        <div className="hs-speed" role="group" aria-label="演出のはやさ">
          <span className="hs-speed-l" aria-hidden="true">
            はやさ
          </span>
          {SPEEDS.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={saved.speed === v} onClick={() => update((s) => ({ ...s, speed: v }))}>
              {label}
            </button>
          ))}
        </div>
        <ul className="hs-pats">
          {list.map((p) => (
            <li key={p.id}>
              <PatternCard p={p} seen={saved.seen[p.id] ?? 0} />
              {!p.secret && (
                <button type="button" className="hs-pat-send" aria-label={`「${p.name}」をリンクで送る`} onClick={() => void sendPattern(p)}>
                  送る
                </button>
              )}
            </li>
          ))}
          {!open9 && (
            <li className="hs-pats-lock">
              <div className="hs-pat hs-pat--lock">
                <span className="hs-pat-pv hs-pat-pv--lock" aria-hidden="true">
                  ？
                </span>
                <span className="hs-pat-name">9 つ目の演出</span>
                <span className="hs-pat-hint">
                  <span className="keep">ひみつのノートで、</span>
                  <span className="keep">{`ひみつを ${UNLOCK_AT}\u00a0こ見つけると開きます`}</span>
                  <span className="keep">{`（いま ${found} / ${SECRET_TOTAL}）`}</span>
                </span>
              </div>
            </li>
          )}
        </ul>
        {/* v0.39.0：おまけの演出（8 つには数えない。2 つとも見ると、ひみつ「おまけの白紙」） */}
        <h3 className="hs-pats-extra-h">おまけの演出</h3>
        <ul className="hs-pats hs-pats--extra">
          {EXTRA_PATTERNS.map((p) => (
            <li key={p.id}>
              <PatternCard p={p} seen={saved.seen[p.id] ?? 0} />
              <button type="button" className="hs-pat-send" aria-label={`「${p.name}」をリンクで送る`} onClick={() => void sendPattern(p)}>
                送る
              </button>
            </li>
          ))}
        </ul>
        <label className="hs-every">
          <input type="checkbox" checked={saved.every} onChange={(e) => setEvery(e.currentTarget.checked, OPENING_EVERY_COOKIE)} />
          <span>
            このページを開くたびに、演出を見る
            <small>（ふだんは、ブラウザを閉じるまでに 1 回だけ）</small>
          </span>
        </label>
      </div>
    </section>
  );
}

/** 演出のカード。見えたら、その演出のとちゅうの 1 こまを小さく描く。マウスをのせると、小さな見本が動く（パソコン） */
function PatternCard({ p, seen }: { p: PatternMeta; seen: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  // 見本を描く道具（マウスをのせたときに動かす。描けるようになるまでは null）
  const live = useRef<{ start(): void; stop(): void } | null>(null);

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    let dead = false;
    let raf = 0;
    // v0.39.0：カードが消えるとき、見本の裏のキャンバスを片付ける（iPhone はキャンバスの合計に上限がある）
    let cleanup: (() => void) | null = null;
    const setup = async () => {
      const make = await loadPattern(p.id);
      if (dead) return;
      const W = c.clientWidth || 160;
      const H = c.clientHeight || 100;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      const ctx = c.getContext("2d");
      const off = document.createElement("canvas");
      off.width = c.width;
      off.height = c.height;
      const octx = off.getContext("2d");
      if (!ctx || !octx) return;
      const cs = getComputedStyle(c);
      const env: Env = { paper: cs.getPropertyValue("--hs-paper").trim() || "#fbfaf6", dyes: DYES, seed: 3, font: cs.fontFamily, pixelFont: cs.fontFamily, mini: true };
      const scene = make(W, H, env);
      cleanup = () => {
        scene.dispose?.();
        off.width = 0;
        off.height = 0;
      };
      const draw = (t: number) => {
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
        scene.render(octx, t);
        // 下にホームの絵（空の色と、白いカード）を描いてから、演出の 1 こまを重ねる
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#cde7fb");
        g.addColorStop(1, "#eef7ff");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "rgba(255,255,255,.9)";
        for (const [x, y, w, h] of HOME_BOXES) ctx.fillRect(x * W, y * H, w * W, h * H);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(off, 0, 0);
      };
      const still = scene.preview ?? scene.end * 0.42;
      draw(still);
      live.current = {
        start() {
          cancelAnimationFrame(raf);
          const t0 = performance.now();
          const loop = (now: number) => {
            // 始まりから終わりまでをくり返す（終わりのあと、少し間をあける）
            draw((now - t0) % (scene.end + 600));
            raf = requestAnimationFrame(loop);
          };
          raf = requestAnimationFrame(loop);
        },
        stop() {
          cancelAnimationFrame(raf);
          draw(still);
        },
      };
    };
    // 見えるところに来てから描く（はじめのページを重くしない）
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          void setup().catch(() => {});
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(c);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      live.current = null;
      io.disconnect();
      cleanup?.();
    };
  }, [p.id]);

  // マウスをのせたら動かす（さわる画面・動きを減らす設定では動かさない）
  const enter = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    live.current?.start();
  };
  const leave = () => live.current?.stop();

  return (
    <button
      type="button"
      className={p.secret ? "hs-pat hs-pat--secret" : "hs-pat"}
      style={{ "--c": p.color } as CSSProperties}
      onClick={() => {
        live.current?.stop();
        requestPlay([p.id]);
      }}
      onPointerEnter={enter}
      onPointerLeave={leave}
    >
      <canvas ref={cv} className="hs-pat-pv" aria-hidden="true" />
      {/* v0.52.0：--n は 題名の 字の 数（ひみつの 演出は うしろの「 ★」の ぶんも 足す）。長い 題名だけ 字を 小さく して 1 行に おさめる */}
      <span className="hs-pat-name" style={{ "--n": [...p.name].length + (p.secret ? 1.9 : 0.3) } as CSSProperties}>
        {p.name}
      </span>
      {/* v0.52.0：ことばの 間を あけて 書いた 説明（空白が 2 つ 以上）は、空白の 所で おる（せまい 画面で「もこも｜この」と おれないように） */}
      <span className={(p.hint.match(/ /g) ?? []).length >= 2 ? "hs-pat-hint is-wakachi" : "hs-pat-hint"}>{p.hint}</span>
      <span className={seen ? "hs-pat-seen is-seen" : "hs-pat-seen"}>{seen ? `見た（${seen} 回）` : "未視聴"}</span>
    </button>
  );
}
