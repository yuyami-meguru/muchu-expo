"use client";

/*
 * 白紙のキャンバス（ひみつのホーム）。押したところに絵の具のしずくが落ちて、にじむ。指でなぞると線になる。
 * 2026-11-30 ユーザー「限界まで面白さやギミックの追加をお願いします！！」→「白紙のページに、新しい物語が奏でられる。」を、自分の手で描けるように。
 * - 絵の具の計算は secret-paint-engine.ts。ここは、押す・なぞる・ボタン・音・記録
 * - 色は白いバンダナの 8 色（ドレミファソラシド）と「にじいろ」（落とすたびに次の色）。［音を出す］がオンなら、しずくごとにその色の音
 * - ［おまかせで落とす］8 色のしずくが上から落ちてくる（キーボードだけでも描ける）・［白紙にもどす］左から右へふき取る・［絵を保存する］PNG で保存
 * - 落としたしずくの数は記録に残す（30 しずくで、ひみつ「白紙の画家」）。保存すると、ひみつ「作品の保存」
 * - ほかのしかけ：押したままにすると絵の具が足されて、水たまりが大きくなる・ときどき、しぶきがはねる・8 色ぜんぶ使うと知らせ・100 しずくなどで知らせ・
 *   夢中いろみくじの［この色で、キャンバスに描く］で、出た色が選ばれる（PAINT_COLOR_EVENT）
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { COLOR_NAMES, createPaint, DYES, NOTE_NAMES, PAINT_COLOR_EVENT, type PaintEngine, type RainDrop } from "./secret-paint-engine";
import { playNote } from "./secret-sound";
import { emit, getSaved, primeAudio, track, unlock, update, useSaved } from "./secret-store";
import { countUp } from "./secret-together";
import "../secret-play.css";

const CAPTION = "エンカレ夢中万博 2026.11.28";
const FILE = "hakushi-no-canvas.png";
/** おまかせのしずくが、上から落ちてくる時間（ミリ秒） */
const FALL_MS = 260;
/** 色の札に書く音の名前（8 つ目も「ド」。読み上げは NOTE_NAMES の「高いド」） */
const CHIP = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
/** 白い字のほうが読みやすい色（赤・青） */
const LIGHT_TEXT = [true, false, false, false, false, true, false, false];
const MILESTONES = [
  { n: 100, title: "100 しずく！", sub: "白紙が、にぎやかになってきました" },
  { n: 300, title: "300 しずく！", sub: "もう、りっぱな画家です" },
  { n: 1000, title: "1000 しずく！", sub: "白紙のキャンバスの名人です" },
];

/** 落としたしずくの数を記録に足す（30 で、ひみつ「白紙の画家」。100・300・1000 で知らせ） */
function saveDrops(n: number) {
  if (n <= 0) return;
  // v0.33.0：みんなの数にも足す（secret-together.tsx）
  countUp("drops", n);
  track("drops", n);
  const before = getSaved().drops;
  update((s) => ({ ...s, drops: s.drops + n }));
  const after = before + n;
  if (after >= 30) unlock("paint");
  MILESTONES.forEach((m, i) => {
    if (before < m.n && after >= m.n) emit({ type: "toast", title: m.title, sub: m.sub, color: DYES[(i * 3 + 4) % 8] });
  });
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 色を選んだときの音（音を出す設定のとき）。色はその音、にじいろはドレミファソラシドを駆け上がる */
function colorSound(i: number) {
  if (!getSaved().sound) return;
  if (i >= 0) playNote({ n: SCALE[i], kind: "box", v: 0.45 });
  else SCALE.forEach((n, k) => playNote({ n, kind: "box", v: 0.3 }, undefined, undefined, k * 0.05));
}

export function SecretPaint() {
  const saved = useSaved();
  const cvRef = useRef<HTMLCanvasElement>(null);
  const grainRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const palRef = useRef<HTMLDivElement>(null);
  const eng = useRef<PaintEngine | null>(null);
  const timers = useRef<number[]>([]);
  const fallSeq = useRef(0);
  /** 選んだ色（-1 はにじいろ） */
  const [sel, setSel] = useState(-1);
  const [blank, setBlank] = useState(true);
  const [wiping, setWiping] = useState(false);
  /** 記録に足す前の、しずくの数と、次の色（にじいろのとき） */
  const [live, setLive] = useState({ pending: 0, next: 0 });
  const [falls, setFalls] = useState<{ k: number; list: RainDrop[] }[]>([]);
  const [flash, setFlash] = useState(0);
  const [said, setSaid] = useState("");
  const [saving, setSaving] = useState(false);
  /** スマホで、共有から保存できなかったときに見せる絵（長押しで保存してもらう） */
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const ts = timers.current;
    let pending = 0;
    let flushT = 0;
    let uiRaf = 0;
    let lastNote = 0;
    let told8 = false;
    const used = new Set<number>();
    /** 描いている指・マウス（押したときのキャンバスの位置） */
    const rects = new Map<number, DOMRect>();

    // しずくの数は、ひと筆ごとにまとめて記録に足す（なぞっているあいだ、何度も書きこまない）
    const flush = () => {
      window.clearTimeout(flushT);
      flushT = 0;
      const k = pending;
      pending = 0;
      if (!k) return;
      setLive((l) => (l.pending ? { ...l, pending: 0 } : l));
      saveDrops(k);
    };

    const e = createPaint(cv, {
      onDrop(ci, kind) {
        pending++;
        if (getSaved().sound) {
          const t = performance.now();
          // なぞっているときは、1 秒に 6 回まで
          if (kind !== "drag" || t - lastNote >= 160) {
            lastNote = t;
            playNote({ n: SCALE[ci], kind: "box", v: 0.35 });
          }
        }
        // 自分の手で 8 色ぜんぶ使ったら、知らせ（おまかせは数えない）
        if (kind !== "rain" && !told8) {
          used.add(ci);
          if (used.size === 8) {
            told8 = true;
            emit({ type: "toast", title: "8 色ぜんぶ使った絵！", sub: "同じ白から、それぞれの色へ。" });
          }
        }
        if (!uiRaf)
          uiRaf = requestAnimationFrame(() => {
            uiRaf = 0;
            setLive({ pending, next: e.nextColor() });
          });
        window.clearTimeout(flushT);
        flushT = window.setTimeout(() => {
          if (!rects.size) flush();
        }, 900);
      },
      onBlank(b) {
        setBlank(b);
        if (b) used.clear();
      },
      onWipe(on) {
        setWiping(on);
      },
    });
    eng.current = e;
    if (grainRef.current) grainRef.current.style.backgroundImage = `url(${e.grainUrl()})`;

    const fit = () => {
      const r = cv.getBoundingClientRect();
      e.resize(r.width, r.height);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    fit();

    const down = (ev: PointerEvent) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      // 音の用意は、押したこのときに（ブラウザの決まり）
      primeAudio();
      const r = cv.getBoundingClientRect();
      if (!e.down(ev.pointerId, ev.clientX - r.left, ev.clientY - r.top)) return;
      rects.set(ev.pointerId, r);
      try {
        cv.setPointerCapture(ev.pointerId);
      } catch {
        /* つかめなくても、キャンバスの上なら描ける */
      }
      ev.preventDefault();
    };
    const move = (ev: PointerEvent) => {
      const r = rects.get(ev.pointerId);
      if (!r) return;
      // 速く動かしても線がとぎれないよう、あいだの動きも使う
      const list = typeof ev.getCoalescedEvents === "function" ? ev.getCoalescedEvents() : [];
      e.move(
        ev.pointerId,
        (list.length ? list : [ev]).map((p) => ({ x: p.clientX - r.left, y: p.clientY - r.top, t: p.timeStamp })),
      );
    };
    const up = (ev: PointerEvent) => {
      if (!rects.delete(ev.pointerId)) return;
      // スマホは、指をはなしたときにしか音の用意ができない
      if (ev.type === "pointerup") primeAudio();
      e.up(ev.pointerId);
      if (!rects.size) flush();
    };
    const noMenu = (ev: Event) => ev.preventDefault();
    // 画面の外ではなした・ほかの画面に移ったときも、筆を終わりにする（つかめなかったときの念のため）
    const upAnywhere = (ev: PointerEvent) => {
      if (rects.has(ev.pointerId)) up(ev);
    };
    const endAll = () => {
      for (const id of [...rects.keys()]) {
        rects.delete(id);
        e.up(id);
      }
      flush();
    };
    const hide = () => {
      if (document.visibilityState === "hidden") endAll();
    };
    // 夢中いろみくじの［この色で、キャンバスに描く］：出た色を選ぶ（画面は、みくじの側でこの見出しまで動かす）
    const fromMikuji = (ev: Event) => {
      const i = (ev as CustomEvent<unknown>).detail;
      if (typeof i !== "number" || i < -1 || i > 7) return;
      setSel(i);
      e.setColor(i);
      colorSound(i);
      setSaid(i >= 0 ? `${COLOR_NAMES[i]}（${NOTE_NAMES[i]}）を選びました。キャンバスを押すと、この色が落ちます` : "にじいろを選びました");
      // キーボードで使う人のために、選んだ色のボタンへ
      requestAnimationFrame(() => palRef.current?.querySelectorAll<HTMLButtonElement>("button")[i + 1]?.focus({ preventScroll: true }));
    };
    window.addEventListener(PAINT_COLOR_EVENT, fromMikuji);
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("lostpointercapture", up);
    cv.addEventListener("contextmenu", noMenu);
    window.addEventListener("pointerup", upAnywhere);
    window.addEventListener("pointercancel", upAnywhere);
    window.addEventListener("blur", endAll);
    document.addEventListener("visibilitychange", hide);
    // 確かめる用（開発中だけ）：キャンバスから計算の時間を見られるように
    if (process.env.NODE_ENV !== "production") Object.assign(cv, { __paint: e });

    return () => {
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      cv.removeEventListener("lostpointercapture", up);
      cv.removeEventListener("contextmenu", noMenu);
      window.removeEventListener("pointerup", upAnywhere);
      window.removeEventListener("pointercancel", upAnywhere);
      window.removeEventListener("blur", endAll);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener(PAINT_COLOR_EVENT, fromMikuji);
      cancelAnimationFrame(uiRaf);
      window.clearTimeout(flushT);
      saveDrops(pending);
      e.destroy();
      eng.current = null;
      for (const t of ts) window.clearTimeout(t);
    };
  }, []);

  const pick = (i: number) => {
    primeAudio();
    setSel(i);
    eng.current?.setColor(i);
    colorSound(i);
  };

  const rain = () => {
    const e = eng.current;
    if (!e) return;
    primeAudio();
    const still = reducedMotion();
    const list = e.rain(still ? 0 : FALL_MS);
    if (!list.length) return;
    setSaid("8 色のしずくを落としました");
    if (still) return;
    // 上から落ちてくるしずく（落ちたら、そこからにじむ）
    const k = ++fallSeq.current;
    setFalls((f) => [...f, { k, list }]);
    const end = Math.max(...list.map((d) => d.delay)) + FALL_MS + 120;
    timers.current.push(window.setTimeout(() => setFalls((f) => f.filter((x) => x.k !== k)), end));
  };

  const clear = () => {
    const e = eng.current;
    if (!e || blank || wiping) return;
    primeAudio();
    e.clear(!reducedMotion());
    if (getSaved().sound) playNote({ kind: "swish", v: 0.7 });
    setSaid("白紙にもどしました");
  };

  const save = async () => {
    const e = eng.current;
    if (!e || saving) return;
    primeAudio();
    setSaving(true);
    try {
      const font = headRef.current ? getComputedStyle(headRef.current).fontFamily : "sans-serif";
      const blob = await e.toBlob(CAPTION, font);
      if (!blob) throw new Error("no image");
      // スマホ（さわる画面）は、写真に残せるように「共有」から（iPhone の「画像を保存」）。できなければ、ファイルとして保存
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "白紙のキャンバス" });
          unlock("save");
          setSaid("絵を共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      // v0.32.2：スマホ（とくに LINE などのアプリの中のブラウザ）は、ファイルの保存が何も起きないことがある
      // → 絵を大きく見せて、長押しで保存してもらう
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        unlock("save");
        setSaid("絵を出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // 保存が始まるまで少し待ってから、URL を片付ける
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      unlock("save");
      setFlash((f) => f + 1);
      if (getSaved().sound) [0, 7, 12].forEach((n, k) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, k * 0.08));
      setSaid(`絵を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setSaving(false);
    }
  };

  const nextIdx = sel >= 0 ? sel : live.next;
  const count = saved.drops + live.pending;

  return (
    <section className="hm-sec hm-sec--alt hs-paint" aria-labelledby="hs-paint-h">
      <div className="hm-wrap">
        <h2 id="hs-paint-h" ref={headRef} className="hm-h2 px-title">
          白紙のキャンバス
        </h2>
        <p className="hm-lead">
          <span className="keep">押したところに、</span>
          <span className="keep">絵の具が落ちてにじみます。</span>
          <span className="keep">指でなぞると、</span>
          <span className="keep">線になります。</span>
        </p>
        <div className="hs-paint-box">
          <div className={wiping ? "hs-paint-frame is-wiping" : "hs-paint-frame"}>
            <canvas
              ref={cvRef}
              className="hs-paint-cv"
              width={360}
              height={270}
              role="img"
              aria-label={blank ? "白紙のキャンバス（何も描かれていない白い紙）" : "白紙のキャンバスに描いた、絵の具の絵"}
            />
            <div ref={grainRef} className="hs-paint-grain" aria-hidden="true" />
            {blank && !wiping && (
              <p className="hs-paint-hint" aria-hidden="true">
                <Sprite name="paint" size={48} />
                <span>ここを押してみてね</span>
              </p>
            )}
            {falls.map((b) => (
              <div key={b.k} className="hs-paint-falls" aria-hidden="true">
                {b.list.map((d) => (
                  <i
                    key={d.ci}
                    style={{ left: `${d.x * 100}%`, "--y": `${d.y * 100}%`, "--c": DYES[d.ci], animationDelay: `${d.delay}ms`, animationDuration: `${FALL_MS}ms` } as CSSProperties}
                  />
                ))}
              </div>
            ))}
            {wiping && <span className="hs-paint-wiper" aria-hidden="true" />}
            {flash > 0 && <span key={flash} className="hs-paint-flash" aria-hidden="true" />}
          </div>

          {/* 広い画面では、キャンバスの右に並べる */}
          <div className="hs-paint-side">
            <div className="hs-paint-stat">
              <p className="hs-paint-count">
                落としたしずく：<b>{count}</b>
              </p>
              <p className="hs-paint-next">
                つぎの色：
                <i style={{ "--c": DYES[nextIdx] } as CSSProperties} aria-hidden="true" />
                {COLOR_NAMES[nextIdx]}（{NOTE_NAMES[nextIdx]}）
              </p>
            </div>

            <div ref={palRef} className="hs-paint-pal" role="group" aria-label="絵の具の色">
              <button type="button" className="hs-paint-sw hs-paint-sw--rainbow" aria-pressed={sel === -1} onClick={() => pick(-1)}>
                <span>にじいろ</span>
              </button>
              {DYES.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  className={LIGHT_TEXT[i] ? "hs-paint-sw is-light" : "hs-paint-sw"}
                  style={{ "--c": c } as CSSProperties}
                  aria-pressed={sel === i}
                  aria-label={`${COLOR_NAMES[i]}（${NOTE_NAMES[i]}）`}
                  onClick={() => pick(i)}
                >
                  <span aria-hidden="true">{CHIP[i]}</span>
                </button>
              ))}
            </div>

            <div className="hs-paint-bar">
              <button type="button" className="hm-btn hm-btn--main" onClick={rain}>
                おまかせで落とす
              </button>
              <button type="button" className="hm-btn" onClick={clear} aria-disabled={blank || wiping}>
                白紙にもどす
              </button>
              <button type="button" className="hm-btn" onClick={save} aria-busy={saving}>
                絵を保存する
              </button>
            </div>
          </div>
          {preview && (
            <div className="hs-paint-preview" role="dialog" aria-modal="true" aria-label="保存する絵">
              <div className="hs-paint-preview-in">
                {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った絵（blob の URL）なので、next/image は使えない */}
                <img src={preview} alt="白紙のキャンバスに描いた絵" />
                <p>
                  <span className="keep">絵を長押しして、</span>
                  <span className="keep">「写真に保存」などを選んでください。</span>
                </p>
                <button
                  type="button"
                  className="hm-btn hm-btn--main"
                  autoFocus
                  onClick={() => {
                    URL.revokeObjectURL(preview);
                    setPreview(null);
                  }}
                >
                  とじる
                </button>
              </div>
            </div>
          )}
          <p className="sr-only" aria-live="polite">
            {said}
          </p>
        </div>
      </div>
    </section>
  );
}
