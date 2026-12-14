"use client";

/*
 * v0.52.0（2026-12-15 ユーザー「22 周目も足す」）：かくれたしかけ 3 つ。
 * - まいにちの しろ（mainichi）：ちがう日に つづけて 来ると、2 日めから「N 日 つづけて 来たね！」（その日 1 回）。
 *   7 日 つづいたら ひみつ と コイン 7 まい（コインは はじめの 1 回だけ）。7 日・14 日…の 日は、7 つの はんこが 上に ならぶ。
 *   来た日は secret-store.ts の days（その端末で 来た日の 一覧。さいごの 60 日）から 数える。日づけは 見ている人の 日づけ（todayKey）
 * - おうちの しろ（ouchi）：ホーム画面に 入れた アイコンから ひらく（display-mode: standalone。manifest.ts が standalone）と、
 *   下から 小さな おうちが 出て、しろが 手を ふる（その日 1 回）。ひみつ と コイン 3 まい（コインは はじめの 1 回だけ）
 * - しろの おんどく（ondoku）：このページの ことばを えらぶと（なぞる・ながおし）、左下に しろが 出て、えらんだ ことばを 1 文字ずつ「よむ」
 *   （音を出す設定なら ピコピコ）。よみおわって 消えたら ひみつ。えらぶのを やめたら すぐ 消える。さわれない 絵（下の ボタンも 押せる）
 * 動きを減らす設定の人には、動かさずに 出すだけ。残す所は localStorage の muchu-shikake52：{ v: 1, mDay, mPaid, oDay, oPaid }
 * 手元（next dev）だけ：window.__muchuShikake52.mainichi(n) / .streak() / .ouchi() / .ondoku(text)、?hsApp=1 で「ホーム画面から ひらいた」ことに
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { playNote } from "./secret-sound";
import { addCoins, emit, getSaved, todayKey, unlock } from "./secret-store";
import "../secret-shikake52.css";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const KEY = "muchu-shikake52";
type Rec = { v: 1; mDay: string; mPaid: boolean; oDay: string; oPaid: boolean };
const EMPTY: Rec = { v: 1, mDay: "", mPaid: false, oDay: "", oPaid: false };
const isDay = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

function readRec(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Record<keyof Rec, unknown>> | null) : null;
    if (!v || typeof v !== "object") return EMPTY;
    return { v: 1, mDay: isDay(v.mDay) ? v.mDay : "", mPaid: v.mPaid === true, oDay: isDay(v.oDay) ? v.oDay : "", oPaid: v.oPaid === true };
  } catch {
    return EMPTY;
  }
}
/** 残せたら true（残せない ブラウザでは、コインは わたさない＝読みこむたびに ふえないように） */
function writeRec(r: Rec): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(r));
    return true;
  } catch {
    return false;
  }
}

/** YYYY-MM-DD の 前の日 */
function prevDay(day: string): string {
  const t = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) - 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
/** きょうまで、1 日も あけずに 来た 日の 数（きょうを 入れて） */
function streakOf(days: readonly string[], today: string): number {
  const set = new Set(days);
  set.add(today);
  let n = 0;
  let d = today;
  while (set.has(d) && n < 400) {
    n++;
    d = prevDay(d);
  }
  return n;
}

/** ホーム画面の アイコンから ひらいたか */
function openedAsApp(): boolean {
  try {
    if (process.env.NODE_ENV !== "production" && new URLSearchParams(window.location.search).get("hsApp") === "1") return true;
    if (window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches) return true;
    return (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

const GOAL_DAYS = 7;
const MAINICHI_COINS = 7;
const OUCHI_COINS = 3;
const MAINICHI_DELAY = 3200;
const OUCHI_DELAY = 1800;
const STAMP_MS = 3600;
const HOUSE_MS = 3800;
const STAMP_COLORS = ["#e2453c", "#f39a2b", "#e0b40e", "#5fbe85", "#4aa9d8", "#3b5cc4", "#8e7cf0"] as const;

/* おんどく */
const SETTLE_MS = 700;
const CLEAR_MS = 250;
const CHAR_MS = 80;
const HOLD_MS = 1800;
const READ_MAX = 40;
const SEL_MIN = 2;
const SEL_MAX = 400;
/** ピコピコの 高さ（ペンタトニック。字の 番号で えらぶ） */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16] as const;
const QUIET = /[\s、。，．・「」『』（）()！？!?…ー〜~,.:;'"]/;

type Read = { id: number; chars: string[]; n: number };

function selectionNow(): Selection | null {
  const sel = window.getSelection();
  return sel && !sel.isCollapsed && sel.rangeCount > 0 ? sel : null;
}
/** いま えらばれている ことば（ページの 字だけ。入力らんや しろの ふきだしの中は 見ない） */
function selectedText(): string {
  const sel = selectionNow();
  if (!sel) return "";
  const node = sel.anchorNode;
  const el = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
  if (el?.closest("input, textarea, select, [contenteditable='true'], .hs-ondoku")) return "";
  const t = sel.toString().replace(/\s+/g, " ").trim();
  return t.length >= SEL_MIN && t.length <= SEL_MAX ? t : "";
}

export function SecretShikake52() {
  const [stamp, setStamp] = useState(0);
  const [house, setHouse] = useState(0);
  const [read, setRead] = useState<Read | null>(null);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (f: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.delete(t);
        f();
      }, ms);
      timers.add(t);
      return t;
    };
    const sound = () => getSaved().sound;

    /* ───── まいにちの しろ ───── */
    const mainichi = (force?: number) => {
      const day = todayKey();
      const n = force ?? streakOf(getSaved().days, day);
      const r = readRec();
      if (n < 2 || (force === undefined && r.mDay === day)) {
        if (n >= GOAL_DAYS) unlock("mainichi");
        return;
      }
      const goal = n >= GOAL_DAYS;
      const pay = goal && !r.mPaid;
      const kept = writeRec({ ...r, mDay: day, mPaid: r.mPaid || goal });
      if (pay && kept) addCoins(MAINICHI_COINS);
      emit({
        type: "toast",
        title: `${n} 日 つづけて 来たね！`,
        sub: goal ? `まいにちの しろ${pay && kept ? `。コイン +${MAINICHI_COINS}` : ""}` : `あと ${GOAL_DAYS - n} 日 つづけると…？`,
        color: "#5fbe85",
      });
      const party = goal && n % GOAL_DAYS === 0;
      if (sound()) (party ? [0, 2, 4, 5, 7, 9, 11, 12] : [0, 4, 7]).forEach((x, i) => playNote({ n: x, kind: "bell", v: 0.16 }, undefined, undefined, i * 0.08));
      if (party && !reduced()) {
        setStamp((s) => s + 1);
        later(() => setStamp(0), STAMP_MS);
      }
      if (goal) later(() => unlock("mainichi"), 1600);
    };
    later(() => mainichi(), MAINICHI_DELAY);

    /* ───── おうちの しろ ───── */
    const ouchi = (force = false) => {
      if (!force && !openedAsApp()) return;
      const day = todayKey();
      const r = readRec();
      if (force || r.oDay !== day) {
        const pay = !r.oPaid;
        const kept = writeRec({ ...r, oDay: day, oPaid: true });
        if (pay && kept) addCoins(OUCHI_COINS);
        const toast = () => emit({ type: "toast", title: "おかえり！ おうちの しろ", sub: `ホーム画面から 来てくれて ありがとう${pay && kept ? `。コイン +${OUCHI_COINS}` : ""}`, color: "#f39a2b" });
        if (sound()) [7, 4, 0, 12].forEach((x, i) => playNote({ n: x, kind: "box", v: 0.3 }, undefined, undefined, i * 0.12));
        if (reduced()) {
          toast();
        } else {
          // おうちは 下の 知らせと かさなるので、知らせは おうちが しずんでから
          setHouse((h) => h + 1);
          later(() => setHouse(0), HOUSE_MS);
          later(toast, HOUSE_MS - 500);
        }
      }
      later(() => unlock("ouchi"), reduced() ? 2400 : HOUSE_MS + 900);
    };
    later(() => ouchi(), OUCHI_DELAY);

    /* ───── しろの おんどく ───── */
    let readId = 0;
    let reading = "";
    let settleT = 0;
    let tickT = 0;
    let doneFirst = false;
    const stopRead = () => {
      window.clearTimeout(settleT);
      window.clearInterval(tickT);
      settleT = 0;
      tickT = 0;
      readId++;
      reading = "";
      setRead(null);
    };
    const startRead = (raw: string) => {
      window.clearInterval(tickT);
      tickT = 0;
      const chars = Array.from(raw.length > READ_MAX ? `${raw.slice(0, READ_MAX)}…` : raw);
      const id = ++readId;
      reading = raw;
      const finish = () => {
        window.clearInterval(tickT);
        tickT = 0;
        later(() => {
          if (readId !== id) return;
          setRead(null);
          reading = "";
          // 消えてから ひみつ（知らせが しろに かさならないように）
          if (!doneFirst) {
            doneFirst = true;
            later(() => unlock("ondoku"), 400);
          }
        }, HOLD_MS);
      };
      if (reduced()) {
        setRead({ id, chars, n: chars.length });
        finish();
        return;
      }
      let n = 0;
      setRead({ id, chars, n: 0 });
      tickT = window.setInterval(() => {
        if (readId !== id) return;
        const c = chars[n] ?? "";
        n++;
        setRead({ id, chars, n });
        if (c && !QUIET.test(c) && sound()) playNote({ n: PENTA[(c.codePointAt(0) ?? 0) % PENTA.length], kind: "chip", v: 0.1 });
        if (n >= chars.length) finish();
      }, CHAR_MS);
    };
    // えらんでいる あいだは 何度も 来るので、字を 読むのは 止まってから（ここでは 字を 読まない）
    const onSel = () => {
      window.clearTimeout(settleT);
      if (!selectionNow()) {
        // えらぶのを やめたら、すぐ 消える（よみおわる 前なら、ひみつは わたさない）
        if (reading) settleT = window.setTimeout(stopRead, CLEAR_MS);
        return;
      }
      settleT = window.setTimeout(() => {
        settleT = 0;
        const t = selectedText();
        if (t && t !== reading) startRead(t);
      }, SETTLE_MS);
    };
    document.addEventListener("selectionchange", onSel);

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __muchuShikake52?: unknown }).__muchuShikake52 = {
        mainichi: (n = GOAL_DAYS) => mainichi(Math.max(2, Math.floor(n))),
        streak: () => streakOf(getSaved().days, todayKey()),
        ouchi: () => ouchi(true),
        ondoku: (text = "しろが よむよ") => startRead(String(text)),
      };
    }
    return () => {
      document.removeEventListener("selectionchange", onSel);
      window.clearTimeout(settleT);
      window.clearInterval(tickT);
      for (const t of timers) window.clearTimeout(t);
      timers.clear();
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuShikake52?: unknown }).__muchuShikake52;
    };
  }, []);

  if (!stamp && !house && !read) return null;
  const talking = read ? read.n < read.chars.length : false;
  return createPortal(
    <>
      {stamp ? (
        <div key={`s${stamp}`} className="hs-mainichi" aria-hidden="true">
          {STAMP_COLORS.map((c, i) => (
            <span key={c} className="hs-mainichi-st" style={{ color: c, animationDelay: `${i * 160}ms` }}>
              {i + 1}
            </span>
          ))}
        </div>
      ) : null}
      {house ? (
        <div key={`h${house}`} className="hs-ouchi" aria-hidden="true">
          <Sprite name="house" size={96} className="hs-ouchi-house" />
          <Sprite name="shiro" size={44} className="hs-ouchi-kid" />
          <span className="hs-ouchi-b">おかえり！</span>
        </div>
      ) : null}
      {read ? (
        <div key={`r${read.id}`} className="hs-ondoku" aria-hidden="true">
          <Sprite name="shiro" size={44} className={talking ? "hs-ondoku-kid is-talk" : "hs-ondoku-kid"} />
          <p className="hs-ondoku-b">{read.chars.slice(0, read.n).join("") || "\u00a0"}</p>
        </div>
      ) : null}
    </>,
    document.body,
  );
}
