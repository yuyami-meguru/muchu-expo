"use client";

/*
 * しろの ねんがじょう（ひみつのホーム）。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 2027 年（ひつじ年）の 年賀状の 絵の めんを つくって、画像で 保存する。家の プリンターで はがきに 印刷できる（あて名の めんは ない）。
 * 絵と 決まりは secret-nenga-art.ts
 * - 紙・あいさつ（決まった ことば。書き方・色・場所）・ひとこと（2 つまで）・年の 行・ドット絵の スタンプ。自由に 書く 所は ない
 * - スタンプ：トレーを おすと はる・ゆびで うごかす・2 本の ゆびで 大きさ（＋−でも）・さわると いちばん 上へ・むき・いろ・けす。
 *   キーボードでも（はった スタンプの ボタンで、矢印・＋−・Delete）
 * - ［おまかせ］で すてきな 1 まい・［できた！］で しあげ（保存の ボタンと 印刷の 案内）
 * - 保存：スマホは 共有の 画面（だめなら 大きく 見せて 長押し）、パソコンは ファイルで（nenga-2027.png。1000 × 1480）。どこにも 送らない
 * - ごほうび：［できた！］か 保存の 0.8 秒あと（それより 早く ページを はなれたら その とき）に、この ページで 1 回だけ track("nenga")。
 *   画像で 保存したら unlock("nenga") と 夢中コイン +1（1 日 2 まいまで）
 * - 記録は その端末だけ（localStorage の muchu-nenga。{ v: 1, design, saves, coinDay, coinN }）。さいごの 1 まいを おぼえる。残せない ブラウザでも 遊べる
 * - 動きつづける 絵は ない（かわった ときだけ 描く）。章が 近づくまで 見本も 描かない
 * - 確かめる用（手元の 画面だけ）：window.__muchuNenga（peek・set・omakase・finish・save・png）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import {
  ALL_TEXT, BGS, cardBlob, clamp, cleanDesign, drawCard, GOLD, GREETS, iconURL, INK_NAMES, INKS, MAX_STAMPS, MSGS, omakase, baseCanvas, POSES,
  S_MAX, S_MIN, SAMPLE, findSpot, stampBox, stampDef, STAMPS, STYLES, tintHex, tintName, W, H, WHITE_TINT, YEARS,
  type BgId, type Design, type Fonts, type Stamp, type StampKind,
} from "./secret-nenga-art";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-nenga.css";

const DEV = process.env.NODE_ENV !== "production";
const rand = () => Math.random();
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const FILE = "nenga-2027.png";
const COIN_DAY = 2;
const keepAll = (ts: readonly string[]) => ts.map((t) => <span key={t} className="keep">{t}</span>);
/** 空白の 所でだけ 折る（ことばの とちゅうで 折らない） */
const words = (s: string) => s.split(" ").flatMap((w, i) => [i ? " " : "", <span key={i} className="keep">{w}</span>]);
function ring(kind: "box" | "bell" | "chip" | "pop" | "pluck" | "swish", v: number, ns: readonly number[], gap = 0.08) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}

/* ───── その端末だけの 記録（localStorage の muchu-nenga） ───── */

const KEY = "muchu-nenga";
type Rec = { v: 1; design: Design | null; saves: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, design: null, saves: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const count = (n: unknown, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, design: cleanDesign(o.design), saves: count(o.saves, 1e6), coinDay: day, coinN: day ? count(o.coinN, COIN_DAY) : 0 };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
/** 記録を かえる（keep＝false は 画面だけ。指で うごかしている あいだ） */
function saveRec(next: Rec, keep = true) {
  recNow = next;
  if (keep)
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* 残せない ブラウザでも、この 画面の あいだは つづきが できる */
    }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
const designOf = () => getRec().design ?? SAMPLE;
function edit(fn: (d: Design) => Design, keep = true) {
  saveRec({ ...getRec(), design: fn(designOf()) }, keep);
}
const patch = (id: number, fn: (s: Stamp) => Stamp, keep = true) => edit((d) => ({ ...d, stamps: d.stamps.map((s) => (s.id === id ? fn(s) : s)) }), keep);

/* ───── ごほうび（0.8 秒あと。ページを はなれる ときは すぐ） ───── */

/** この ページで、もう track した */
let tracked = false;
let owe = { track: false, unlock: false, coins: 0 };
let payT = 0;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: false, unlock: false, coins: 0 };
  if (o.track) track("nenga");
  if (o.unlock) unlock("nenga");
  if (o.coins) addCoins(o.coins);
}
function later(o: Partial<typeof owe>) {
  owe = { track: owe.track || !!o.track, unlock: owe.unlock || !!o.unlock, coins: owe.coins + (o.coins ?? 0) };
  window.clearTimeout(payT);
  payT = window.setTimeout(payOut, 800);
}

/* ───── 画面 ───── */

const I_MINUS = ["........", "........", "........", "cccccccc", "cccccccc", "........", "........", "........"];
const I_PLUS = ["...cc...", "...cc...", "...cc...", "cccccccc", "cccccccc", "...cc...", "...cc...", "...cc..."];
const I_FLIP = ["..c...c..", ".cc...cc.", "ccccccccc", ".cc...cc.", "..c...c.."];
const I_TRASH = ["..cccc..", "cccccccc", "........", ".cccccc.", ".c.cc.c.", ".c.cc.c.", ".c.cc.c.", ".cccccc."];
type Tab = "kami" | "aisatsu" | "hitokoto" | "stamp";
const TABS: readonly (readonly [Tab, string])[] = [["kami", "かみ"], ["aisatsu", "あいさつ"], ["hitokoto", "ひとこと"], ["stamp", "スタンプ"]];
type Drag = { kind: "st"; pid: number; id: number; x0: number; y0: number; fx: number; fy: number; rw: number; rh: number } | { kind: "pinch"; id: number; d0: number; s0: number };
const greetText = (d: Design) => (GREETS.find((g) => g.id === d.greet)?.lines ?? []).join(" ");
const nameOf = <T extends string>(list: readonly { id: T; name: string }[], id: T) => list.find((x) => x.id === id)?.name ?? "";
/** 紙の 小さな 見本（10 px の マスを 1 画素で） */
const paperIcons = new Map<BgId, string>();
function paperIcon(bg: BgId) {
  let u = paperIcons.get(bg);
  if (u === undefined) {
    try {
      u = baseCanvas(bg, 100).toDataURL("image/png");
    } catch {
      u = "";
    }
    paperIcons.set(bg, u);
  }
  return u;
}

export function SecretNenga() {
  const rec = useRec();
  const d = rec.design ?? SAMPLE;
  const [sel, setSel] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("stamp");
  const [done, setDone] = useState(false);
  const [tint, setTint] = useState(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [sr, setSr] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [pw, setPw] = useState(0);
  const [near, setNear] = useState(false);
  const [redraw, setRedraw] = useState(0);
  const [pop, setPop] = useState(0);
  const [sure, setSure] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const leadRef = useRef<HTMLParagraphElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const fontsRef = useRef<Fonts>({ dot: "monospace", maru: "sans-serif" });
  const baseRef = useRef<{ key: string; cv: HTMLCanvasElement } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const ptsRef = useRef(new Map<number, { x: number; y: number }>());
  const moveRef = useRef<{ id: number; fn: (s: Stamp) => Stamp } | null>(null);
  const rafRef = useRef(0);
  const say = (t: string) => setSr((s) => (s === t ? `${t} ` : t));

  // 絵に 描く 字：見出しの ドットの 字と、本文の まるい 字（使う 字の ぶんだけ 読みこむ。読めたら 描き直す）
  useEffect(() => {
    const fam = (el: Element | null, fb: string) => (el && getComputedStyle(el).fontFamily) || fb;
    const f = (fontsRef.current = { dot: fam(headRef.current, "monospace"), maru: fam(leadRef.current, "sans-serif") });
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) return;
    let alive = true;
    const bump = () => void (alive && setRedraw((t) => t + 1));
    Promise.race([Promise.all([fonts.load(`400 80px ${f.dot}`, ALL_TEXT), fonts.load(`700 80px ${f.maru}`, ALL_TEXT)]), wait(4000)]).then(bump, bump);
    fonts.addEventListener("loadingdone", bump);
    return () => {
      alive = false;
      fonts.removeEventListener("loadingdone", bump);
    };
  }, []);
  // 章が 近づいたら 描きはじめる・見本の 大きさ（画面の 幅 × 画素の こまかさ）
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => setPw(Math.min(1200, Math.max(1, Math.round(el.clientWidth * Math.min(2, window.devicePixelRatio || 1))))));
    ro?.observe(el);
    if (typeof IntersectionObserver === "undefined") {
      const t = window.setTimeout(() => setNear(true), 0);
      return () => (window.clearTimeout(t), ro?.disconnect());
    }
    const io = new IntersectionObserver((es) => void (es.some((e) => e.isIntersecting) && (setNear(true), io.disconnect())), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => (io.disconnect(), ro?.disconnect());
  }, []);
  // 見本を 描く（保存する 画像と 同じ 描き方。紙と 字は 下じきに しておき、スタンプを うごかす あいだは スタンプだけ 描き直す）
  useEffect(() => {
    const cv = cvRef.current;
    const x = near && pw && cv ? cv.getContext("2d") : null;
    if (!x) return;
    const key = [d.bg, pw, d.greet, d.style, d.ink, d.pos, d.msgs.join("+"), d.year, redraw].join(":");
    if (baseRef.current?.key !== key) baseRef.current = { key, cv: baseCanvas(d.bg, pw, d, fontsRef.current) };
    drawCard(x, pw / W, d, fontsRef.current, baseRef.current.cv);
  }, [d, pw, near, redraw]);
  // ページを はなれる・章が なくなる ときは、ごほうびを すぐ
  useEffect(() => {
    window.addEventListener("pagehide", payOut);
    return () => {
      window.removeEventListener("pagehide", payOut);
      window.cancelAnimationFrame(rafRef.current);
      payOut();
    };
  }, []);
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);
  // ［ぜんぶ けす］は 2 回 おす（1 回目から 2.6 秒）
  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), 2600);
    return () => window.clearTimeout(t);
  }, [sure]);

  /* ── スタンプ ── */

  const selSt = done ? undefined : d.stamps.find((s) => s.id === sel);
  const toFront = (id: number) =>
    edit((x) => {
      const i = x.stamps.findIndex((s) => s.id === id);
      return i < 0 || i === x.stamps.length - 1 ? x : { ...x, stamps: [...x.stamps.slice(0, i), ...x.stamps.slice(i + 1), x.stamps[i]] };
    });
  const resize = (id: number, k: number) => patch(id, (s) => ({ ...s, s: clamp(s.s * 1.25 ** k, S_MIN, S_MAX) }));
  const nudge = (id: number, dx: number, dy: number) => patch(id, (s) => ({ ...s, x: clamp(s.x + dx, 0, 1), y: clamp(s.y + dy, 0, 1) }));
  const add = (k: StampKind) => {
    primeAudio();
    if (d.stamps.length >= MAX_STAMPS) return say(`スタンプは ${MAX_STAMPS}\u00a0こまでです。どれかを けすと、また はれます。`);
    const def = stampDef(k);
    const id = Math.max(0, ...d.stamps.map((s) => s.id)) + 1;
    // あいている 所に（あいさつ・ひとこと・ほかの スタンプと なるべく かさならない）
    const [x, y] = findSpot(d, k, def.base, rand);
    edit((o) => ({ ...o, stamps: [...o.stamps, { id, k, c: def.tint ? tint : WHITE_TINT, x, y, s: def.base, f: false }] }));
    setSel(id);
    ring(def.tint ? "box" : "pop", 0.4, [def.tint && tint < 8 ? SCALE[tint] : 7]);
    say(`${def.name}を はりました。はがきの 上で、ゆびや マウスで うごかせます。`);
    // はった スタンプが 画面の 上に かくれていたら、見える 所まで（下の トレーを 見ている とき）
    requestAnimationFrame(() => {
      const r = stageRef.current?.getBoundingClientRect();
      const sy = r ? r.top + y * r.height : 200;
      if (sy < 100) window.scrollBy({ top: sy - 180, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };
  const remove = (id: number) => {
    const s = d.stamps.find((x) => x.id === id);
    if (!s) return;
    edit((x) => ({ ...x, stamps: x.stamps.filter((q) => q.id !== id) }));
    setSel(null);
    ring("swish", 0.5, [0]);
    say(`${stampDef(s.k).name}を けしました。`);
    requestAnimationFrame(() => stageRef.current?.querySelector<HTMLButtonElement>("[data-sid]")?.focus({ preventScroll: true }));
  };
  const clearAll = () => {
    if (!d.stamps.length) return;
    if (!sure) return setSure(true);
    setSure(false);
    edit((x) => ({ ...x, stamps: [] }));
    setSel(null);
    ring("swish", 0.5, [0]);
    say("スタンプを ぜんぶ けしました。");
  };
  const onStampKey = (e: KeyboardEvent<HTMLButtonElement>, id: number) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const k = e.key;
    if (k === "ArrowLeft" || k === "ArrowRight") nudge(id, k === "ArrowLeft" ? -step : step, 0);
    else if (k === "ArrowUp" || k === "ArrowDown") nudge(id, 0, ((k === "ArrowUp" ? -step : step) * W) / H);
    else if (k === "+" || k === "=") resize(id, 1);
    else if (k === "-" || k === "_") resize(id, -1);
    else if (k === "Delete" || k === "Backspace") remove(id);
    else if (k === "Escape") setSel(null);
    else return;
    e.preventDefault();
    if (k !== "Delete" && k !== "Backspace" && k !== "Escape") setSel(id);
  };

  /* ── はがきの 上の ゆび・マウス（1 本で うごかす・2 本で 大きさ） ── */

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (done || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    const pts = ptsRef.current;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、はがきの 上なら うごかせる */
    }
    if (pts.size >= 2) {
      const g = dragRef.current;
      const st = d.stamps.find((s) => s.id === (g?.kind === "st" ? g.id : sel));
      const [a, b] = [...pts.values()];
      dragRef.current = st && pts.size === 2 ? { kind: "pinch", id: st.id, d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), s0: st.s } : null;
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-sid]");
    const st = btn ? d.stamps.find((s) => s.id === Number(btn.dataset.sid)) : undefined;
    if (!btn || !st) {
      setSel(null);
      const ae = document.activeElement;
      if (ae instanceof HTMLElement && ae.dataset.sid) ae.blur();
      dragRef.current = null;
      return;
    }
    e.preventDefault();
    // マウスで おした あとも、矢印の キーで つづけて うごかせるように（ゆびの ときは フォーカスの わを 出さない）
    if (e.pointerType !== "touch") btn.focus({ preventScroll: true });
    setSel(st.id);
    toFront(st.id);
    const rc = e.currentTarget.getBoundingClientRect();
    dragRef.current = { kind: "st", pid: e.pointerId, id: st.id, x0: e.clientX, y0: e.clientY, fx: st.x, fy: st.y, rw: rc.width, rh: rc.height };
  };
  // うごかした 分は 1 こま（rAF）に 1 回だけ 書く（指の しらせが 多くても、描くのは 1 回）
  const flush = () => {
    window.cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    const m = moveRef.current;
    moveRef.current = null;
    if (m) patch(m.id, m.fn, false);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pts = ptsRef.current;
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = dragRef.current;
    if (g?.kind === "pinch" && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const s = clamp((g.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0, S_MIN, S_MAX);
      moveRef.current = { id: g.id, fn: (st) => ({ ...st, s }) };
    } else if (g?.kind === "st" && g.pid === e.pointerId) {
      const [x, y] = [clamp(g.fx + (e.clientX - g.x0) / g.rw, 0, 1), clamp(g.fy + (e.clientY - g.y0) / g.rh, 0, 1)];
      moveRef.current = { id: g.id, fn: (st) => ({ ...st, x, y }) };
    } else return;
    rafRef.current ||= window.requestAnimationFrame(flush);
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ptsRef.current.delete(e.pointerId)) return;
    const g = dragRef.current;
    if (!g || (g.kind === "st" && g.pid !== e.pointerId)) return;
    dragRef.current = null;
    flush();
    saveRec(getRec());
  };

  /* ── おまかせ・できた・保存 ── */

  const doOmakase = () => {
    primeAudio();
    edit((x) => omakase(rand, x));
    setSel(null);
    ring("pluck", 0.35, [0, 4, 7, 12, 16], 0.06);
    say("おまかせで 1 まい つくりました。すきな ところを なおしてね。");
  };
  const finish = () => {
    primeAudio();
    setSel(null);
    setDone(true);
    setPop((p) => p + 1);
    setSaid("");
    ring("bell", 0.32, [0, 4, 7, 12]);
    say("できた！ ［画像で 保存する］で 保存できます。");
    if (!tracked) {
      tracked = true;
      later({ track: true });
    }
    requestAnimationFrame(() => saveRef.current?.focus({ preventScroll: true }));
  };
  const saved = (msg: string) => {
    const r = getRec();
    const day = todayKey();
    const n = r.coinDay === day ? r.coinN : 0;
    const coin = n < COIN_DAY;
    saveRec({ ...r, design: r.design ?? SAMPLE, saves: r.saves + 1, coinDay: day, coinN: coin ? n + 1 : n });
    later({ unlock: true, coins: coin ? 1 : 0, track: !tracked });
    tracked = true;
    setSaid(coin ? `${msg}　夢中コイン +1` : msg);
  };
  const save = async () => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const f = fontsRef.current;
      try {
        await Promise.race([Promise.all([document.fonts.load(`400 80px ${f.dot}`, ALL_TEXT), document.fonts.load(`700 80px ${f.maru}`, ALL_TEXT)]), wait(1500)]);
      } catch {
        /* 字が 読めなくても、ふつうの 字で 描く */
      }
      const blob = await cardBlob(designOf(), f);
      if (!blob) throw new Error("no image");
      // スマホ（さわる 画面）は、写真に 残せるように「共有」から。できなければ、大きく 見せて 長押し。パソコンは ファイルで
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろの ねんがじょう" });
          return saved("画像を、共有の 画面に 出しました。");
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(blob));
        return saved("画像を 出しました。長押しして 保存してね。");
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.35, [0, 7, 12]);
      saved(`画像を 保存しました（${FILE}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setBusy(false);
    }
  };

  // 確かめる用（手元の 画面だけ）。いつも さいごの 関数を よぶ
  const act = useRef({ finish, save, doOmakase });
  useEffect(() => {
    act.current = { finish, save, doOmakase };
  });
  useEffect(() => {
    if (!DEV) return;
    const w = window as unknown as Record<string, unknown>;
    const png = async () => {
      const b = await cardBlob(designOf(), fontsRef.current);
      if (!b) return "";
      return new Promise<string>((ok) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.readAsDataURL(b);
      });
    };
    w.__muchuNenga = {
      peek: () => ({ design: designOf(), rec: getRec(), owe: { ...owe }, tracked }),
      set: (p: Partial<Design>) => edit((x) => ({ ...x, ...p })),
      omakase: () => act.current.doOmakase(),
      finish: () => act.current.finish(),
      save: () => act.current.save(),
      png,
    };
    return () => void delete w.__muchuNenga;
  }, []);

  /* ── 見た目 ── */

  const today = rec.coinDay === todayKey() ? rec.coinN : 0;
  const order = new Map(d.stamps.map((s, i) => [s.id, i + 1]));
  const byId = [...d.stamps].sort((a, b) => a.id - b.id);
  const label = `ねんがじょうの 見本：${nameOf(BGS, d.bg)}・あいさつ「${greetText(d)}」（${nameOf(POSES, d.pos)}・${nameOf(STYLES, d.style)}・${INK_NAMES[d.ink]}）${d.msgs.length ? `・ひとこと ${d.msgs.length}` : ""}・スタンプ ${d.stamps.length}\u00a0こ`;
  const opt = (key: string | number, on: boolean, pick: () => void, body: ReactNode, cls = "hs-ng-opt", aria?: string, color?: string) => (
    <button key={key} type="button" className={cls} style={color ? ({ "--c": color } as CSSProperties) : undefined} aria-pressed={on} aria-label={aria} onClick={() => (primeAudio(), ring("chip", 0.22, [12]), pick())}>
      {body}
    </button>
  );
  const head = (id: string, t: string, sub?: string) => (
    <p className="hs-ng-k" id={id}>
      {t}
      {sub && <small>{sub}</small>}
    </p>
  );
  const ph = pw ? Math.round((pw * H) / W) : 1;

  return (
    <section className="hm-sec hs-ng" aria-labelledby="hs-ng-h">
      <div className="hm-wrap">
        <h2 id="hs-ng-h" ref={headRef} className="hm-h2 px-title">
          しろの<wbr />ねんがじょう
        </h2>
        <p ref={leadRef} className="hm-lead">
          <span className="keep">{"スタンプと 色で、"}</span>
          <span className="keep">{"ねんがじょうを つくろう。"}</span>
        </p>

        <div className={done ? "hs-ng-box is-done" : "hs-ng-box"}>
          <div className="hs-ng-left">
            <div
              ref={stageRef} className="hs-ng-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp}
              onContextMenu={done ? undefined : (e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={near ? pw || 1 : 1} height={near ? ph : 1} role="img" aria-label={label} />
              {!done && (
                <div className="hs-ng-stk">
                  {byId.map((s) => {
                    const b = stampBox(s);
                    return (
                      <button
                        key={s.id} type="button" data-sid={s.id} className="hs-ng-st" aria-pressed={sel === s.id} aria-label={`はった スタンプ：${stampDef(s.k).name}`} aria-describedby="hs-ng-kbd"
                        style={{ left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%`, zIndex: order.get(s.id) }}
                        onClick={() => setSel(s.id)} onKeyDown={(e) => onStampKey(e, s.id)}
                      />
                    );
                  })}
                </div>
              )}
              {done && pop > 0 && <span key={pop} className="hs-ng-hanko" aria-hidden="true">できた</span>}
            </div>

            {!done && (
              <div className="hs-ng-tool">
                {selSt ? (
                  <div className="hs-ng-tools" role="group" aria-label={`えらんだ スタンプ（${stampDef(selSt.k).name}）`}>
                    <button type="button" className="hs-ng-tb" aria-disabled={selSt.s <= S_MIN} onClick={() => resize(selSt.id, -1)}>
                      <Pixels rows={I_MINUS} size={14} />
                      <span>小さく</span>
                    </button>
                    <button type="button" className="hs-ng-tb" aria-disabled={selSt.s >= S_MAX} onClick={() => resize(selSt.id, 1)}>
                      <Pixels rows={I_PLUS} size={14} />
                      <span>大きく</span>
                    </button>
                    <button type="button" className="hs-ng-tb" aria-pressed={selSt.f} onClick={() => patch(selSt.id, (s) => ({ ...s, f: !s.f }))}>
                      <Pixels rows={I_FLIP} size={18} />
                      <span>むき</span>
                    </button>
                    {stampDef(selSt.k).tint && (
                      <button type="button" className="hs-ng-tb" aria-label={`いろ（いまは ${tintName(selSt.c)}）`} onClick={() => patch(selSt.id, (s) => ({ ...s, c: (s.c + 1) % 9 }))}>
                        <i className="hs-ng-dot" style={{ background: tintHex(selSt.c) }} />
                        <span>いろ</span>
                      </button>
                    )}
                    <button type="button" className="hs-ng-tb is-del" onClick={() => remove(selSt.id)}>
                      <Pixels rows={I_TRASH} size={14} />
                      <span>けす</span>
                    </button>
                  </div>
                ) : (
                  <p className="hs-ng-tip">{keepAll(d.stamps.length ? ["はった スタンプは、", "おすと えらべます。", "ゆびで うごかせるよ"] : ["［スタンプ］から、", "はってみよう"])}</p>
                )}
              </div>
            )}
            {!done && (
              <div className="hs-ng-acts">
                <button type="button" className="hm-btn hs-ng-omakase" onClick={doOmakase}>
                  <Sprite name="dice" size={26} />
                  おまかせ
                </button>
                <button type="button" className="hm-btn hm-btn--main" onClick={finish}>
                  <Sprite name="sparkle" size={24} />
                  できた！
                </button>
              </div>
            )}
          </div>

          <div className="hs-ng-right">
            {done ? (
              <div className="hs-ng-fin">
                <button ref={saveRef} type="button" className="hm-btn hm-btn--main hs-ng-save" onClick={save} aria-busy={busy}>
                  <Sprite name="nenga" size={28} />
                  {busy ? "つくっています…" : "画像で 保存する"}
                </button>
                <p className="hs-ng-said" aria-live="polite">
                  {said || keepAll(["できた！", "すてきな ねんがじょう。"])}
                </p>
                <p className="hs-ng-print">
                  <Sprite name="postcard" size={30} />
                  <span>
                    {keepAll(["いえの プリンターで、", "はがきに 印刷できます", "（あて名の めんは ありません）"])}
                    <small>{keepAll(["印刷するときは、", "紙の 大きさを「はがき」に してね"])}</small>
                  </span>
                </p>
                <p className="hs-ng-coin">{keepAll(today < COIN_DAY ? ["保存すると 夢中コイン +1", `（きょうは あと ${COIN_DAY - today}\u00a0まい）`] : ["きょうの コインは もらいました。", "保存は なんかいでも できます"])}</p>
                <button type="button" className="hm-btn hs-ng-back" onClick={() => setDone(false)}>
                  もっと なおす
                </button>
              </div>
            ) : (
              <>
                <div className="hs-ng-tabs" role="group" aria-label="つくる もの">
                  {TABS.map(([id, name]) => (
                    <button key={id} type="button" className="hs-ng-tab" aria-pressed={tab === id} aria-controls="hs-ng-panel" onClick={() => setTab(id)}>
                      {name}
                    </button>
                  ))}
                </div>
                <div id="hs-ng-panel" className="hs-ng-panel">
                  {tab === "kami" && (
                    <div className="hs-ng-grid is-paper" role="group" aria-label="紙">
                      {BGS.map((b) =>
                        opt(b.id, d.bg === b.id, () => edit((x) => ({ ...x, bg: b.id })), (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 小さな 絵（data URL） */}
                            <img src={paperIcon(b.id)} alt="" width={40} height={59} />
                            <span>{words(b.name)}</span>
                          </>
                        )),
                      )}
                    </div>
                  )}
                  {tab === "aisatsu" && (
                    <>
                      {head("hs-ng-g-k", "あいさつ")}
                      <div className="hs-ng-grid is-words" role="group" aria-labelledby="hs-ng-g-k">
                        {GREETS.map((g) => opt(g.id, d.greet === g.id, () => edit((x) => ({ ...x, greet: g.id })), <span>{words(g.lines.join(" "))}</span>))}
                      </div>
                      {head("hs-ng-p-k", "ばしょ")}
                      <div className="hs-ng-grid is-3" role="group" aria-labelledby="hs-ng-p-k">
                        {POSES.map((p) => opt(p.id, d.pos === p.id, () => edit((x) => ({ ...x, pos: p.id })), <><i className={`hs-ng-pos is-${p.id}`} aria-hidden="true" /><span>{p.name}</span></>))}
                      </div>
                      {head("hs-ng-s-k", "かきかた")}
                      <div className="hs-ng-grid is-4" role="group" aria-labelledby="hs-ng-s-k">
                        {STYLES.map((s) => opt(s.id, d.style === s.id, () => edit((x) => ({ ...x, style: s.id })), <><b className={`hs-ng-sty is-${s.id}`} aria-hidden="true">あ</b><span>{s.name}</span></>))}
                      </div>
                      {head("hs-ng-i-k", "いろ")}
                      <div className="hs-ng-sws" role="group" aria-labelledby="hs-ng-i-k">
                        {INKS.map((c, i) => opt(i, d.ink === i, () => edit((x) => ({ ...x, ink: i })), null, i === GOLD ? "hs-ng-sw is-gold" : "hs-ng-sw", INK_NAMES[i], c))}
                      </div>
                    </>
                  )}
                  {tab === "hitokoto" && (
                    <>
                      {head("hs-ng-m-k", "ひとこと", "（2\u00a0つまで）")}
                      <div className="hs-ng-grid is-words" role="group" aria-labelledby="hs-ng-m-k">
                        {MSGS.map((m, i) => {
                          const at = d.msgs.indexOf(i);
                          const pick = () => edit((x) => ({ ...x, msgs: at >= 0 ? x.msgs.filter((q) => q !== i) : [...x.msgs, i].slice(-2) }));
                          return opt(i, at >= 0, pick, <>{at >= 0 && <b className="hs-ng-no" aria-hidden="true">{at + 1}</b>}<span>{words(m)}</span></>);
                        })}
                      </div>
                      {head("hs-ng-y-k", "年")}
                      <div className="hs-ng-grid is-3" role="group" aria-labelledby="hs-ng-y-k">
                        {YEARS.map((y, i) => opt(i, d.year === i, () => edit((x) => ({ ...x, year: i })), <span>{y ? y.replace("年", "\u00a0年") : "なし"}</span>))}
                      </div>
                    </>
                  )}
                  {tab === "stamp" && (
                    <>
                      {head("hs-ng-c-k", "いろ", "（しろの バンダナ・ほし など）")}
                      <div className="hs-ng-sws" role="group" aria-labelledby="hs-ng-c-k">
                        {[0, 1, 2, 3, 4, 5, 6, 7, WHITE_TINT].map((i) =>
                          opt(i, tint === i, () => (setTint(i), selSt && stampDef(selSt.k).tint && patch(selSt.id, (s) => ({ ...s, c: i }))), null, "hs-ng-sw", tintName(i), tintHex(i)),
                        )}
                      </div>
                      <div className="hs-ng-tray" role="group" aria-label="スタンプ（おすと はれます）">
                        {STAMPS.map((s) => (
                          <button key={s.k} type="button" className="hs-ng-ts" style={{ backgroundImage: `url(${iconURL(s.k, s.tint ? tint : WHITE_TINT)})` }} aria-label={`${s.name}を はる`} onClick={() => add(s.k)} />
                        ))}
                      </div>
                      <div className="hs-ng-row">
                        <p className="hs-ng-count">
                          はった スタンプ：<b>{d.stamps.length}</b>
                          {"\u00a0"}こ
                        </p>
                        <button type="button" className="hm-btn hs-ng-sm" aria-disabled={!d.stamps.length} onClick={clearAll}>
                          {sure ? "ほんとに けす？" : "ぜんぶ けす"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
            <SoundSwitch className="hs-ng-sound" />
          </div>
        </div>

        <p id="hs-ng-kbd" className="sr-only">
          矢印キーで うごかせます（Shift キーと いっしょだと 大きく うごきます）。＋と −の キーで 大きさ、Delete キーで けせます。
        </p>
        <p className="sr-only" aria-live="polite">
          {sr}
        </p>

        {shown && (
          <div className="hs-ng-shown" role="dialog" aria-modal="true" aria-label="保存する 画像" onKeyDown={(e) => void (e.key === "Escape" && (setShown(null), saveRef.current?.focus()))}>
            <div className="hs-ng-shown-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt="しろの ねんがじょうで 作った 画像" />
              <p>{keepAll(["画像を 長押しして、", "「写真に 保存」などを えらんでね。"])}</p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={() => (setShown(null), saveRef.current?.focus())}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
