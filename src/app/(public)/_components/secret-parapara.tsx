"use client";

/*
 * パラパラ工房（ひみつのホーム）。v0.46.0（2026-12-05 ユーザー「16 周目も足す」）。
 * 白紙のノートに 1 まいずつ絵をかいて、パラパラまんがの アニメにする。うごく GIF で保存できる。
 * - 絵のデータ・ペン・記録・おてほん・GIF の組み立ては secret-parapara-art.ts、GIF の形は secret-parapara-gif.ts
 * - ノート（160 × 120 マス。くっきり大きく）・コマは 12 まいまで（下の帯。押すと そのコマへ）。前のコマを うすく見せる（はじめは オン）
 * - ペン：くろ・8 色・けしゴム × ほそい・ふつう・ふとい。［もどす］（コマごと）・［白紙に］・［コピー］（つぎのコマに）・［けす］（かいてあるコマは 2 回押す）・［＋］（さいごに白紙）
 * - ［うごかす！］1 秒に 4・8・12 まい で くりかえす（ノートのかどが めくれる。音を出す人は、ぱらっと）。
 *   とまる：もう一度押す・ノートを押す・ほかのタブ・演出が始まる・この章から遠くはなれる
 * - さいごのコマまで 1 回見たとき：絵のあるコマが 2 まい いじょうなら、きょうのおねがい track("anime")（うごかすたびに 1 回）。
 *   かいたコマ（線 3 本いじょう・前のコマと ちがう絵。コピーは線の数も うつす）が 8 まい いじょうなら、ひみつ「アニメ作家」unlock("anime")
 * - おてほん 3 つ（しろのジャンプ・お花・ボール）：入れると前の絵は［まえの 絵に もどす］で もどせる（その画面のあいだ）
 * - 保存：スマホは「共有」から → できなければ大きく見せて長押し。パソコンはファイル（muchu-parapara.gif）
 * - 絵をかくのは指・マウスだけ。ほかは ぜんぶ キーボードでも使える（Ctrl+Z で もどす）。動きを減らす設定：かどの めくれ・はねる動きを しない
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { blank, changed, COLORS, dot, EXAMPLES, frameOf, getDoc, getSnap, H, INK, line, makeGif, MAX, NAMES, paint, saveNow, storedSize, useDoc, W, type Fps, type Frame } from "./secret-parapara-art";
import { playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-parapara.css";

const FILE = "muchu-parapara.gif";
/** ペンの さしわたし（マス）。けしゴムは大きめ */
const PEN = [2, 4, 7];
const ERASE = [6, 10, 16];
const SIZES = ["ほそい", "ふつう", "ふとい"];
/** ペンの ならび：くろ・8 色・けしゴム（0） */
const PENS = [INK, 1, 2, 3, 4, 5, 6, 7, 8, 0];
const SPEEDS: { fps: Fps; name: string }[] = [
  { fps: 4, name: "おそい" },
  { fps: 8, name: "ふつう" },
  { fps: 12, name: "はやい" },
];
const HELLO = "1\u00a0まいずつ 絵を かいて、［うごかす！］\u2060を おしてね";
/** うごかしているあいだに出す字（とまったら、この字に もどる＝ほかのタブ・遠くへ・演出で とまったときも） */
const STOPPED = "とめました。もう一度 おすと、また うごくよ";

/* ───── 小さな道具（時刻・画面の設定は、押したときと動きの中だけで呼ぶ） ───── */

const now = () => performance.now();
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const fontOf = (h: HTMLElement | null) => (h ? getComputedStyle(h).fontFamily : "") || "sans-serif";
const tone = (n: number, kind: NoteKind, v: number, delay = 0) => {
  if (getSaved().sound) playNote({ n, kind, v }, undefined, undefined, delay);
};
const nth = (i: number) => `${i + 1}\u00a0まいめ`;
const curFrame = () => {
  const d = getDoc();
  return d.frames[d.cur];
};
/** ［もどす］の記録に入れる（コマごとに 20 回まで） */
function remember(f: Frame) {
  f.hist.push({ px: f.px.slice(), n: f.n });
  if (f.hist.length > 20) f.hist.shift();
}
/** さいごのコマまで 1 回見た：おねがい と ひみつ */
function reward() {
  const s = getSnap();
  if (s.filled >= 2) track("anime");
  if (s.drawn >= 8) unlock("anime");
}
/** おてほんを入れる（いまの絵に線があれば、もどせるように とっておく） */
function loadExample(k: number) {
  const d = getDoc();
  if (d.frames.some((f) => f.n > 0)) d.backup = d.frames;
  Object.assign(d, { frames: EXAMPLES[k].make().map((px) => frameOf(px)), cur: 0, fps: 8 });
  changed();
}
/** 確かめる用：コマを まとめて入れる（色の番号のならび。線の数は strokes） */
function setFrames(list: ArrayLike<number>[], strokes = 3) {
  const d = getDoc();
  d.frames = list.slice(0, MAX).map((a) => frameOf(Uint8Array.from({ length: W * H }, (_, i) => Math.min(9, Math.max(0, Math.trunc(a[i] ?? 0)))), strokes));
  d.cur = 0;
  changed();
  return d.frames.length;
}
/** いまの絵の GIF（いまの はやさで） */
const gifOf = (font: string) => {
  const d = getDoc();
  return makeGif(
    d.frames.map((f) => f.px),
    d.fps,
    font,
  );
};

type Stroke = { id: number; x: number; y: number; r: DOMRect; f: Frame; c: number; d: number };

export function SecretParapara() {
  const snap = useDoc();
  const secRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const cornerRef = useRef<HTMLSpanElement>(null);
  const stripRef = useRef<HTMLOListElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const thumbs = useRef(new Map<number, HTMLCanvasElement>());
  const stroke = useRef<Stroke | null>(null);
  const drawRaf = useRef(0);
  /** うごかしている：いま見せているコマ・1 回 見おわったか */
  const at = useRef(0);
  const looped = useRef(false);
  const armT = useRef(0);
  const api = useRef({ play: () => {}, stop: () => {} });

  /** 0 は けしゴム */
  const [pen, setPen] = useState(INK);
  const [size, setSize] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(0);
  const [near, setNear] = useState(false);
  const [msg, setMsg] = useState(HELLO);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [armDel, setArmDel] = useState(false);

  /** ノートに いまのコマを描く（前のコマを うすく） */
  const paintMain = () => {
    const d = getDoc();
    paint(cvRef.current, d.frames[d.cur].px, d.onion && d.cur > 0 ? d.frames[d.cur - 1].px : null);
  };
  /** かいている線は、つぎの描く時に まとめて（1 こまに 1 回） */
  const dirty = () => {
    if (!drawRaf.current)
      drawRaf.current = requestAnimationFrame(() => {
        drawRaf.current = 0;
        paintMain();
      });
  };
  const endStroke = () => {
    const s = stroke.current;
    if (!s) return;
    stroke.current = null;
    s.f.n = Math.min(99, s.f.n + 1);
    s.f.v++;
    changed();
  };
  const stop = () => setPlaying(false);

  // この章が近づいたら描く・遠くはなれたら とめる
  useEffect(() => {
    const el = secRef.current;
    if (!el) return;
    if (typeof IntersectionObserver !== "function") {
      const t = window.setTimeout(() => setNear(true), 0);
      return () => window.clearTimeout(t);
    }
    const soon = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        setNear(true);
        soon.disconnect();
      },
      { rootMargin: "800px 0px" },
    );
    const far = new IntersectionObserver((es) => es[es.length - 1]?.isIntersecting || setPlaying(false), { rootMargin: "200px 0px" });
    soon.observe(el);
    far.observe(el);
    return () => {
      soon.disconnect();
      far.disconnect();
    };
  }, []);

  // ほかのタブ・演出が始まったら とめる。ページを離れるときは記録に書いて、キャンバスを片付ける
  useEffect(() => {
    const ts = thumbs.current;
    const cv = cvRef.current;
    const hide = () => {
      if (document.visibilityState !== "hidden") return;
      setPlaying(false);
      endStroke();
      saveNow();
    };
    const off = on((e) => e.type === "play" && setPlaying(false));
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", saveNow);
    return () => {
      off();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", saveNow);
      cancelAnimationFrame(drawRaf.current);
      drawRaf.current = 0;
      window.clearTimeout(armT.current);
      endStroke();
      saveNow();
      for (const c of [cv, ...ts.values()]) {
        if (!c) continue;
        Object.assign(c, { width: 0, height: 0 });
        delete c.dataset.v;
      }
    };
  }, []);

  // ノート（うごかしているあいだは、うごかす側で描く）
  useEffect(() => {
    if (near && !playing) paintMain();
  }, [snap, near, playing]);

  // コマの帯（かわったコマ・新しく出た帯の絵だけ描き直す。描いた版は canvas に書いておく）
  useEffect(() => {
    if (!near) return;
    for (const f of getDoc().frames) {
      const cv = thumbs.current.get(f.id);
      if (!cv || cv.dataset.v === String(f.v)) continue;
      paint(cv, f.px);
      cv.dataset.v = String(f.v);
    }
  }, [snap, near]);

  // えらんだコマが、帯の中で見えるように（ページは動かさない）
  useEffect(() => {
    const ol = stripRef.current;
    const li = ol?.children[playing ? shown : snap.cur] as HTMLElement | undefined;
    if (!ol || !li) return;
    const [l, r] = [li.offsetLeft - ol.offsetLeft, li.offsetLeft - ol.offsetLeft + li.offsetWidth];
    if (l < ol.scrollLeft) ol.scrollLeft = l - 8;
    else if (r > ol.scrollLeft + ol.clientWidth) ol.scrollLeft = r - ol.clientWidth + 8;
  }, [snap.cur, snap.frames.length, playing, shown]);

  // うごかす（rAF。1 秒に fps まい。さいごまで 1 回見たら、おねがい と ひみつ）
  useEffect(() => {
    const cv = cvRef.current;
    if (!playing || !cv) return;
    const d = getDoc();
    const step = 1000 / d.fps;
    const n = d.frames.length;
    const t0 = now() - at.current * step;
    const each = Math.max(1, Math.round(d.fps / 4));
    let [last, raf] = [-1, 0];
    const tick = () => {
      const i = Math.floor((now() - t0) / step);
      if (i !== last) {
        last = i;
        const k = i % n;
        at.current = k;
        if (d.frames[k]) paint(cv, d.frames[k].px);
        setShown(k);
        const corner = cornerRef.current;
        if (corner && !still() && typeof corner.animate === "function")
          corner.animate([{ transform: "none" }, { transform: "rotate(-14deg) scale(2.3)", offset: 0.4 }, { transform: "none" }], { duration: Math.min(260, step * 0.9), easing: "steps(4, end)" });
        if (i % each === 0) tone(0, "swish", 0.12);
        if (i >= n && !looped.current) {
          looped.current = true;
          reward();
          [0, 4, 7].forEach((m, j) => tone(m + 12, "bell", 0.18, j * 0.06));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, snap.fps]);

  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  /* ── ボタン ── */

  const play = () => {
    primeAudio();
    if (playing) {
      stop();
      setMsg(STOPPED);
      return;
    }
    if (snap.frames.length < 2) {
      setMsg("コマが 2\u00a0まい いじょう あると、うごくよ。［＋］で ふやしてね");
      return;
    }
    endStroke();
    at.current = 0;
    looped.current = false;
    setShown(0);
    setPlaying(true);
    setMsg(STOPPED);
  };
  useEffect(() => {
    api.current = { play, stop };
  });

  const select = (i: number) => {
    stop();
    const d = getDoc();
    if (i === d.cur) return;
    d.cur = i;
    changed(false);
    setArmDel(false);
    setMsg(`${nth(i)}を えらびました${snap.frames[i]?.blank ? "（白紙）" : ""}`);
  };
  const add = (copy: boolean) => {
    stop();
    const d = getDoc();
    if (d.frames.length >= MAX) return setMsg(`コマは ${MAX}\u00a0まいまでです`);
    const f = d.frames[d.cur];
    const to = copy ? d.cur + 1 : d.frames.length;
    d.frames.splice(to, 0, copy ? frameOf(f.px.slice(), f.n) : frameOf());
    d.cur = to;
    changed();
    setArmDel(false);
    tone(SCALE[to % 8] + 12, "chip", 0.25);
    setMsg(copy ? `コピーして、${nth(to)}に しました。少しずつ かえてみよう` : `${nth(to)}（白紙）を 足しました。前のコマが うすく見えるよ`);
  };
  const del = () => {
    stop();
    const d = getDoc();
    if (d.frames.length <= 1) return setMsg("さいごの 1\u00a0まいは けせません（［白紙に］で まっさらに できます）");
    if (!armDel && !blank(d.frames[d.cur].px)) {
      setArmDel(true);
      window.clearTimeout(armT.current);
      armT.current = window.setTimeout(() => setArmDel(false), 4000);
      return setMsg(`${nth(d.cur)}を けしますか？ もう一度 おすと けします`);
    }
    window.clearTimeout(armT.current);
    setArmDel(false);
    const gone = d.cur;
    d.frames.splice(gone, 1);
    d.cur = Math.max(0, gone - 1);
    changed();
    tone(-5, "pop", 0.4);
    setMsg(`${nth(gone)}を けしました。いまは ${d.frames.length}\u00a0まい`);
  };
  const clear = () => {
    stop();
    const f = curFrame();
    if (blank(f.px)) return setMsg("この コマは 白紙です");
    remember(f);
    f.px.fill(0);
    f.n = 0;
    f.v++;
    changed();
    tone(0, "swish", 0.4);
    setMsg("白紙に しました（［もどす］で もとにもどせます）");
  };
  const undo = () => {
    stop();
    const f = curFrame();
    const h = f.hist.pop();
    if (!h) return setMsg("もどせる ものが ありません");
    f.px.set(h.px);
    f.n = h.n;
    f.v++;
    changed();
    setMsg("ひとつ もどしました");
  };
  const pickPen = (c: number) => {
    primeAudio();
    setPen(c);
    if (c === 0) tone(7, "swish", 0.3);
    else tone(c === INK ? -12 : SCALE[c - 1], c === INK ? "pluck" : "box", 0.4);
    setMsg(c ? `${NAMES[c]}の ペン` : "けしゴム");
  };
  const setFps = (fps: Fps) => {
    getDoc().fps = fps;
    changed();
    setMsg(`はやさ：1\u00a0秒に ${fps}\u00a0まい`);
  };
  const toggleOnion = () => {
    const d = getDoc();
    d.onion = !d.onion;
    changed();
    setMsg(d.onion ? "前のコマを うすく 見せます" : "前のコマを 見せません");
  };
  const example = (k: number) => {
    stop();
    primeAudio();
    loadExample(k);
    setArmDel(false);
    [0, 4, 7, 12].forEach((m, j) => tone(m, "box", 0.3, j * 0.06));
    setMsg(`おてほん「${EXAMPLES[k].name}」を 入れました。［うごかす！］\u2060を おしてみよう。かきたしても いいよ`);
  };
  const restore = () => {
    stop();
    const d = getDoc();
    if (!d.backup) return;
    Object.assign(d, { frames: d.backup, backup: null, cur: 0 });
    changed();
    setMsg("まえの 絵に もどしました");
  };

  /* ── 保存（白紙きりえと同じ：スマホは「共有」から → できなければ画像を大きく見せて長押し。パソコンはファイル） ── */

  const save = async () => {
    if (busy) return;
    if (!snap.filled) return setSaid("まず、絵を かいてね");
    primeAudio();
    stop();
    setBusy(true);
    setSaid("");
    try {
      const font = fontOf(headRef.current);
      try {
        await Promise.race([document.fonts.load(`16px ${font}`, "パラパラ工房エンカレ夢中万博・"), wait(1500)]);
      } catch {
        /* 字が読みこめなくても、ふつうの字で描く */
      }
      const blob = new Blob([gifOf(font)], { type: "image/gif" });
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/gif" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "パラパラ工房" });
          setSaid("アニメを、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        setSaid("アニメを出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      [0, 7, 12].forEach((n, k) => tone(n, "bell", 0.35, k * 0.08));
      setSaid(`うごく GIF を 保存しました（${FILE}・${Math.max(1, Math.round(blob.size / 1024))}\u00a0KB）`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてください");
    } finally {
      setBusy(false);
    }
  };
  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };

  // 手元（next dev）で確かめるときだけ
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __muchuParapara?: unknown };
    const font = () => fontOf(document.getElementById("hs-pp-h"));
    w.__muchuParapara = {
      example: (k: number) => (api.current.stop(), loadExample(k), getDoc().frames.length),
      setFrames: (list: ArrayLike<number>[], strokes?: number) => (api.current.stop(), setFrames(list, strokes)),
      play: () => api.current.play(),
      stop: () => api.current.stop(),
      gif: () => gifOf(font()).length,
      gifBase64: () => {
        const b = gifOf(font());
        let s = "";
        for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096));
        return btoa(s);
      },
      frames: () => getDoc().frames.map((f) => Array.from(f.px)),
      state: () => ({ ...getSnap(), stored: storedSize() }),
      save: saveNow,
    };
    return () => {
      delete w.__muchuParapara;
    };
  }, []);

  /* ── 指・マウス（線は、つぎの描く時に まとめて描く） ── */

  const pos = (p: { clientX: number; clientY: number }, r: DOMRect) => [((p.clientX - r.left) / r.width) * W, ((p.clientY - r.top) / r.height) * H];
  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (playing) {
      stop();
      setMsg(STOPPED);
      return;
    }
    if (stroke.current || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、ノートの上なら かける */
    }
    primeAudio();
    const f = curFrame();
    remember(f);
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = pos(e, r);
    const s: Stroke = { id: e.pointerId, x, y, r, f, c: pen, d: pen ? PEN[size] : ERASE[size] };
    dot(f.px, x, y, s.d, s.c);
    stroke.current = s;
    dirty();
  };
  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const s = stroke.current;
    if (!s || s.id !== e.pointerId) return;
    const ne = e.nativeEvent;
    // 速く動かしても線が とぎれないよう、あいだの動きも使う
    const list = typeof ne.getCoalescedEvents === "function" ? ne.getCoalescedEvents() : [];
    for (const p of list.length ? list : [ne]) {
      const [x, y] = pos(p, s.r);
      line(s.f.px, s.x, s.y, x, y, s.d, s.c);
      [s.x, s.y] = [x, y];
    }
    dirty();
  };
  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.id !== e.pointerId) return;
    // スマホは、指をはなしたときにしか音の用意ができない
    if (e.type === "pointerup") primeAudio();
    endStroke();
  };

  /* ── 見た目 ── */

  const n = snap.frames.length;
  const showing = playing ? shown : snap.cur;
  const curMeta = snap.frames[snap.cur];
  const lonely = n === 1 && !!curMeta?.blank && !playing;
  const label = playing ? `${n}\u00a0まいの アニメ（いま ${nth(shown)}）。おすと とまります` : `ノートの ${nth(snap.cur)}${curMeta?.blank ? "（白紙）" : ""}。指や マウスで 絵を かけます`;

  return (
    <section ref={secRef} className="hm-sec hs-pp" aria-labelledby="hs-pp-h">
      <div className="hm-wrap">
        <h2 id="hs-pp-h" ref={headRef} className="hm-h2 px-title">
          パラパラ<wbr />工房
        </h2>
        <p className="hm-lead">
          <span className="keep">{"白紙に 1\u00a0まいずつ 絵を かくと、"}</span>
          <span className="keep">うごく アニメに なるよ。</span>
        </p>

        <div
          className="hs-pp-app"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
              e.preventDefault();
              undo();
            }
          }}
        >
          <div className={playing ? "hs-pp-book is-play" : "hs-pp-book"}>
            <canvas
              ref={cvRef}
              className="hs-pp-cv"
              width={W}
              height={H}
              role="img"
              aria-label={label}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onLostPointerCapture={onUp}
              onContextMenu={(e) => e.preventDefault()}
            />
            <span ref={cornerRef} className="hs-pp-corner" aria-hidden="true" />
            <span className="hs-pp-no" aria-hidden="true">
              {`${showing + 1} / ${n}`}
            </span>
            {lonely && (
              <span className="hs-pp-hint" aria-hidden="true">
                ここに 絵を かいてね
              </span>
            )}
          </div>

          <div className="hs-pp-card hs-pp-tools">
            <div className="hs-pp-pens" role="group" aria-label="ペンの色">
              {PENS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={c ? "hs-pp-pen" : "hs-pp-pen is-erase"}
                  style={{ "--c": COLORS[c] } as CSSProperties}
                  aria-pressed={pen === c}
                  aria-label={c ? NAMES[c] : "けしゴム"}
                  title={c ? NAMES[c] : "けしゴム"}
                  onClick={() => pickPen(c)}
                />
              ))}
            </div>
            <div className="hs-pp-sizes" role="group" aria-label="ペンの ふとさ">
              {SIZES.map((s, i) => (
                <button key={s} type="button" className={`hs-pp-size s${i}`} style={{ "--c": COLORS[pen || INK] } as CSSProperties} aria-pressed={size === i} aria-label={s} title={s} onClick={() => setSize(i)} />
              ))}
              <button type="button" className="hm-btn hs-pp-act" aria-disabled={!curMeta?.undo || undefined} onClick={undo}>
                もどす
              </button>
            </div>
          </div>

          <ol ref={stripRef} className="hs-pp-strip" aria-label="コマ">
            {snap.frames.map((f, i) => (
              <li key={f.id}>
                <button
                  type="button"
                  className={playing && i === shown ? "hs-pp-thumb is-show" : "hs-pp-thumb"}
                  aria-current={i === snap.cur ? "true" : undefined}
                  aria-label={`${nth(i)}${f.blank ? "（白紙）" : ""}`}
                  onClick={() => select(i)}
                >
                  <canvas
                    ref={(el) => {
                      if (el) thumbs.current.set(f.id, el);
                      else thumbs.current.delete(f.id);
                    }}
                    width={W}
                    height={H}
                    aria-hidden="true"
                  />
                  <b aria-hidden="true">{i + 1}</b>
                </button>
              </li>
            ))}
            {n < MAX && (
              <li>
                <button type="button" className="hs-pp-thumb hs-pp-add" aria-label="さいごに 白紙の コマを 足す" onClick={() => add(false)}>
                  ＋
                </button>
              </li>
            )}
          </ol>

          <div className="hs-pp-playrow">
            <button type="button" className={playing ? "hs-pp-play is-on" : "hs-pp-play"} aria-disabled={n < 2 || undefined} onClick={play}>
              <Sprite name="flip" size={30} />
              {playing ? "とめる" : "うごかす！"}
            </button>
            <div className="hs-pp-speeds" role="group" aria-label="はやさ">
              {SPEEDS.map((s) => (
                <button key={s.fps} type="button" className="hs-pp-speed" aria-pressed={snap.fps === s.fps} aria-label={`${s.name}（1\u00a0秒に ${s.fps}\u00a0まい）`} onClick={() => setFps(s.fps)}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <p className="hs-pp-msg" aria-live="polite">
            {playing && msg === STOPPED ? `${n}\u00a0まいの アニメを うごかしています。ノートを おしても とまります` : msg}
          </p>

          <div className="hs-pp-card hs-pp-frame">
            <div className="hs-pp-acts">
              <button type="button" className="hm-btn hs-pp-act" onClick={() => add(true)} aria-disabled={n >= MAX || undefined}>
                コピー
              </button>
              <button type="button" className="hm-btn hs-pp-act" onClick={clear} aria-disabled={!!curMeta?.blank || undefined}>
                白紙に
              </button>
              <button type="button" className={armDel ? "hm-btn hs-pp-act is-arm" : "hm-btn hs-pp-act"} onClick={del} aria-disabled={n <= 1 || undefined}>
                {armDel ? "けす？" : "けす"}
              </button>
            </div>
            <button type="button" className="hs-pp-onion" aria-pressed={snap.onion} onClick={toggleOnion}>
              {snap.onion ? "前のコマを うすく 見せる：オン" : "前のコマを うすく 見せる：オフ"}
            </button>
          </div>

          <div className="hs-pp-card hs-pp-more">
            <p className="hs-pp-h3">おてほん</p>
            <div className="hs-pp-exs" role="group" aria-label="おてほん">
              {EXAMPLES.map((x, k) => (
                <button key={x.name} type="button" className="hm-btn hs-pp-ex" onClick={() => example(k)}>
                  {x.name}
                </button>
              ))}
            </div>
            {snap.backup && (
              <button type="button" className="hs-pp-chip" onClick={restore}>
                まえの 絵に もどす
              </button>
            )}
            <button ref={saveRef} type="button" className="hm-btn hm-btn--main hs-pp-save" aria-busy={busy} onClick={() => void save()}>
              {busy ? "つくっています…" : "うごく GIF で 保存"}
            </button>
            <p className="hs-pp-said" aria-live="polite">
              {said}
            </p>
            {(snap.cut > 0 || snap.nostore) && (
              <p className="hs-pp-note">
                {snap.nostore ? "この ブラウザでは、絵が のこりません（ページを とじると きえます）" : `絵が こまかいので、のこせるのは はじめの ${n - snap.cut}\u00a0まいまでです`}
              </p>
            )}
          </div>
        </div>

        <div className="hs-pp-bar">
          <SoundSwitch />
        </div>

        {preview && (
          <div
            className="hs-pp-preview"
            role="dialog"
            aria-modal="true"
            aria-label="保存する アニメ"
            onKeyDown={(e) => {
              if (e.key === "Escape") closePreview();
              // Tab は、窓の中のボタン（1 つ）だけ
              if (e.key === "Tab") e.preventDefault();
            }}
          >
            <div className="hs-pp-preview-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
              <img src={preview} alt={`パラパラ工房で つくった ${n}\u00a0まいの アニメ`} />
              <p>
                <span className="keep">画像を長押しして、</span>
                <span className="keep">「写真に保存」などを選んでください。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
