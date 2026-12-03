"use client";

/*
 * みんなの数（ひみつのホーム）。2026-11-30 ユーザー「3 周目も足す」
 * （「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」の 3 周目）。
 * このページで、みんなが見た演出・落としたしずく・鳴らしたバンダナ・引いたみくじの合計を出す。
 * - 数えるのは回数だけ。だれがしたか・端末の印は送らない（POST /api/secret/count に、足す数だけ）
 * - 画面の部品が countUp を呼ぶ → この端末の中にためて、20 秒に 1 回まで、まとめて送る。
 *   ほかのアプリへ移る・ページを閉じるときは、ためた分をすぐ送る（sendBeacon。使えなければ keepalive の fetch）
 * - 合計は、この欄が見えそうになったら読む（GET。CDN に 30 秒置く）。自分がした分は、送る前から合計に足して見せる。
 *   1 分たってから、もう一度見えたら読み直す（ほかの人の分がふえていれば、数がふえる）
 * - 読めなかったときは、数のかわりに「—」と、静かな 1 行だけ（エラーの帯は出さない）
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { EveryoneTree } from "./secret-tree";
import "../secret-together.css";

type CountKey = "plays" | "drops" | "notes" | "mikuji";
type Counts = Record<CountKey, number>;

const KEYS: readonly CountKey[] = ["plays", "drops", "notes", "mikuji"];
const API = "/api/secret/count";
/** 1 回に送れる数（窓口の上限と同じ。app/api/secret/count/route.ts） */
// 1 回に送る上限（窓口 /api/secret/count の上限と同じ。v0.35.0 で演出・みくじは 10 に）
const CAP: Counts = { plays: 10, drops: 300, notes: 300, mikuji: 10 };
/** ためておける数（1 回に送れる数の 5 倍まで。電波がずっと無いときに、ふくらみ続けないように） */
const KEEP = 5;
/** まとめて送る間（ミリ秒） */
const FLUSH_MS = 20_000;
/** 送れなかったときは、間を 2 倍ずつあける（20 秒 → 40 秒 → … → 5 分 20 秒まで） */
const MAX_BACKOFF = 4;
/** 合計を読み直す間（読めたとき・読めなかったとき） */
const REREAD_OK_MS = 60_000;
const REREAD_NG_MS = 15_000;
const ZERO: Counts = { plays: 0, drops: 0, notes: 0, mikuji: 0 };

/* ───── 画面に出す数（このページで 1 つ。useSyncExternalStore で読む） ───── */
type View = {
  /** みんなの合計（自分がした分も足した数）。読めるまでは null */
  total: Counts | null;
  /** このページを開いてから、自分がした数 */
  mine: Counts;
  /** wait＝読みこみ中、ok＝読めた、off＝読めなかった */
  status: "wait" | "ok" | "off";
};
const FIRST: View = { total: null, mine: ZERO, status: "wait" };
let view: View = FIRST;
const subs = new Set<() => void>();

function setView(next: View) {
  view = next;
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
const getView = () => view;
const getFirst = () => FIRST;

/* ───── 送る ───── */
/** 送る前の数（ためている分） */
const pending: Counts = { ...ZERO };
/** 送り出した数の合わせ（送れずに戻したら引く）。合計を読んだときに、もう合計に入っている分を見分ける */
const sent: Counts = { ...ZERO };
let timer = 0;
let busy = false;
/** 送っても受け付けられない（11/29 より前・形がちがう・保存先が無いなど）とわかったら、このページではもう送らない */
let stopped = false;
/** 続けて送れなかった回数 */
let fails = 0;
let hooked = false;

const hasPending = () => KEYS.some((k) => pending[k] > 0);

/** 1 回に送る分を、ためた分から取り出す（窓口の上限まで。残りは次に） */
function take(): Partial<Counts> | null {
  const d: Partial<Counts> = {};
  let any = false;
  for (const k of KEYS) {
    const n = Math.min(pending[k], CAP[k]);
    if (n > 0) {
      d[k] = n;
      pending[k] -= n;
      sent[k] += n;
      any = true;
    }
  }
  return any ? d : null;
}

/** 送れなかった分を、ためた分に戻す（次にまた送る） */
function giveBack(d: Partial<Counts>) {
  for (const k of KEYS) {
    const n = d[k] ?? 0;
    sent[k] -= n;
    pending[k] = Math.min(pending[k] + n, CAP[k] * KEEP);
  }
}

function schedule(ms: number) {
  if (timer || stopped || typeof window === "undefined") return;
  timer = window.setTimeout(() => {
    timer = 0;
    void flush();
  }, ms);
}

/** ためた分を送る（20 秒ごと）。混んでいる（429）・サーバーの不具合（5xx）・電波が無いときは戻して、あとで送り直す */
async function flush() {
  if (busy || stopped) return;
  const d = take();
  if (!d) return;
  busy = true;
  let back = false;
  try {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d }), cache: "no-store" });
    if (r.status === 429 || r.status >= 500) back = true;
    // 400・403・409・415 は、送り直しても同じなので、もう送らない（503 は一時的なこともあるので、間をあけて送り直す。v0.35.0）
    else if (!r.ok) stopped = true;
  } catch {
    back = true;
  }
  busy = false;
  if (back) {
    giveBack(d);
    fails = Math.min(fails + 1, MAX_BACKOFF);
  } else fails = 0;
  if (hasPending()) schedule(FLUSH_MS * 2 ** fails);
}

/** いますぐ送る（ほかのアプリへ移る・ページを閉じるとき）。返事は待たない */
function sendNow() {
  try {
    if (stopped) return;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    // 1 回に送れる数を超えてためていたら、何回かに分ける（ふつうは 1 回）
    for (let i = 0; i < KEEP; i++) {
      const d = take();
      if (!d) break;
      const body = JSON.stringify({ d });
      let done = false;
      try {
        done = typeof navigator.sendBeacon === "function" && navigator.sendBeacon(API, new Blob([body], { type: "application/json" }));
      } catch {
        done = false;
      }
      if (!done) fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, cache: "no-store" }).catch(() => {});
    }
  } catch {
    // 送れなくてもよい（数が少し減るだけ）
  }
}

/** ページを離れるときの合図を、はじめて数えたときに 1 回だけ付ける */
function hook() {
  if (hooked) return;
  hooked = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") sendNow();
  });
  window.addEventListener("pagehide", sendNow);
}

/**
 * みんなの数に足す（画面の部品が、演出を見た・しずくを落とした・バンダナを鳴らした・みくじを引いたときに呼ぶ）。
 * 画面の数はすぐふえ、サーバーへは 20 秒に 1 回まで、まとめて送る。何があっても投げない（遊ぶのを止めない）
 */
export function countUp(key: "plays" | "drops" | "notes" | "mikuji", n = 1) {
  try {
    if (typeof window === "undefined" || !KEYS.includes(key)) return;
    const k = Math.floor(n);
    if (!Number.isFinite(k) || k <= 0) return;
    pending[key] = Math.min(pending[key] + k, CAP[key] * KEEP);
    const mine = { ...view.mine, [key]: view.mine[key] + k };
    const total = view.total ? { ...view.total, [key]: view.total[key] + k } : null;
    setView({ ...view, mine, total });
    hook();
    schedule(FLUSH_MS);
  } catch {
    // 数えられなくても、遊ぶのは止めない
  }
}

/* ───── 合計を読む ───── */
let reading = false;
let readAt = 0;

async function readTotal() {
  if (reading) return;
  reading = true;
  readAt = Date.now();
  // 読み始めたときに送り出していた分は、合計に入っている。それより後にした分・送る前の分は、ここで足して見せる
  const before = { ...sent };
  try {
    const r = await fetch(API, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const j = ((await r.json()) ?? {}) as Partial<Record<CountKey, unknown>>;
    const total = { ...ZERO };
    for (const k of KEYS) {
      const base = Number(j[k]);
      const sum = (Number.isFinite(base) && base > 0 ? Math.floor(base) : 0) + view.mine[k] - before[k];
      // 数が減って見えないように（CDN の少し古い合計には、自分が少し前に送った分が入っていないことがある）
      total[k] = Math.max(view.total?.[k] ?? 0, sum);
    }
    setView({ ...view, total, status: "ok" });
  } catch {
    if (view.status !== "ok") setView({ ...view, status: "off" });
  } finally {
    reading = false;
  }
}

/* ───── 画面 ───── */
const CARDS: readonly { key: CountKey; label: string; sprite: SpriteName; size: number; dye?: boolean }[] = [
  { key: "plays", label: "見た演出", sprite: "sparkle", size: 45 },
  { key: "drops", label: "落としたしずく", sprite: "paint", size: 48 },
  { key: "notes", label: "鳴らしたバンダナ", sprite: "note", size: 40 },
  // みくじのバンダナは、8 色を順に（CSS）
  { key: "mikuji", label: "引いたみくじ", sprite: "bandana", size: 51, dye: true },
];

const fmt = (n: number) => n.toLocaleString("ja-JP");

export function SecretTogether() {
  const v = useSyncExternalStore(subscribe, getView, getFirst);
  const ref = useRef<HTMLElement>(null);

  // この欄が見えそうになったら（画面の 300px 手前）合計を読む。はじめの読みこみを軽くするため、開いたときには読まない
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const near = () => {
      if (Date.now() - readAt >= (view.status === "ok" ? REREAD_OK_MS : REREAD_NG_MS)) void readTotal();
    };
    if (typeof IntersectionObserver === "undefined") {
      near();
      return;
    }
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) near();
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={ref} className="hm-sec hs-tg" aria-labelledby="hs-tg-h">
      <div className="hm-wrap">
        <h2 id="hs-tg-h" className="hm-h2 px-title">
          みんなの数
        </h2>
        <p className="hm-lead">
          <span className="keep">このページで、</span>
          <span className="keep">みんながしたことの合計です</span>
          <span className="keep">（だれがしたかは</span>
          <span className="keep">数えていません）。</span>
          <span className="keep">あなたが遊ぶと、</span>
          <span className="keep">すぐに数がふえます。</span>
        </p>
        <ul className="hs-tg-list">
          {CARDS.map((c) => {
            const n = v.total?.[c.key];
            const text = n === undefined ? "" : fmt(n);
            const me = v.mine[c.key];
            return (
              <li key={c.key} className="hs-tg-card">
                <span className={c.dye ? "hs-tg-sp is-dye" : "hs-tg-sp"} aria-hidden="true">
                  <Sprite name={c.sprite} size={c.size} />
                </span>
                {n === undefined ? (
                  <b className="hs-tg-n is-wait">
                    <span aria-hidden="true">{v.status === "off" ? "—" : "…"}</span>
                    <span className="sr-only">{v.status === "off" ? "読みこめませんでした" : "読みこみ中"}</span>
                  </b>
                ) : (
                  // 数が変わるたびに作り直して、ぽんとはねる（CSS の is-pop）。けたが多いときは字を小さく
                  <b key={text} className="hs-tg-n is-pop" data-len={text.length > 7 ? "l" : text.length > 6 ? "m" : undefined}>
                    {text}
                  </b>
                )}
                <span className="hs-tg-label">{c.label}</span>
                {me > 0 && <small className="hs-tg-me">あなた ＋{fmt(me)}</small>}
              </li>
            );
          })}
        </ul>
        {/* v0.44.0：みんなの木（合計を、そだった木の絵に） */}
        <EveryoneTree total={v.total} />
        {v.status === "off" && <p className="hs-tg-note">いまは、みんなの数を読みこめませんでした。少ししてから開き直すと、見られます。</p>}
      </div>
    </section>
  );
}
