"use client";

/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：下のほうの章を、あとから組み立てる（段取りの部分。部品は secret-later.tsx）。
 * 章が 30 をこえて、開いたときに重くなったので、はじめは見出しと説明だけを出しておき、
 * - 画面に近づいた章（上下 1.2 画面ぶん）を、近い順に
 * - 近くに無ければ、手が空いたとき（動かしていない・押していない・演出が出ていない）に、少し先の章（上下 4 画面ぶん）を 1 つずつ
 * 組み立てる。見に行かない章は、組み立てない（スマホの電池と通信のため）。メニューなどから飛んだ章は、すぐに組み立てる
 * （リンクに指をおいたときに、もう読みこみはじめる）。知らせのある章（しろが おでかけから帰ってくる など）は、遠くても手が空いたときに。
 * - ?hsAll=1 で開くと、手が空いたときに全部そろえる（確かめるとき用）
 * - 上のほうの章が組み立って（あとから字の形が届いて）高さが変わっても、見ている所が動かないように、自分で合わせる（keep）
 *   （はじめの入れかえから ぜんぶそろうまで、ブラウザの自動の調整 overflow-anchor は切っておく。Safari には無く、Chrome では仮の章が目印になってずれるため）
 * - 電波が切れているあいだ（offline）は、読みこまずに待つ（一度しっぱいした読みこみは、同じページでは やり直せないため）。もどったら続ける
 * - それでも読みこめなかったとき（サイトが新しくなって、前の版のファイルが無いなど）は、章の中に［ページを よみこみ直す］を出す
 * - ぜんぶそろったら、<html data-hs-later="done">（確かめるときの目印）
 */
import { isLaterId, type LaterId } from "./secret-later-data";

/** まだ組み立てていない章（仮の章） */
export type Slot = {
  id: LaterId;
  el: HTMLElement;
  /** 章のプログラムを読みこむ */
  load: () => Promise<void>;
  /** 読みこんだ章に入れかえる（urgent でないときは、こまぎれに描く） */
  put: (urgent: boolean) => void;
  /** 読みこめなかった */
  fail: () => void;
};

const slots = new Map<LaterId, Slot>();
const failed = new Set<LaterId>();
/** 読みこみに時間がかかっている章（待たずに、ほかの章を先に。読みこめたら入れかわる） */
const slow = new Set<LaterId>();
const near = new Set<LaterId>();
/** 少し先の章 */
const mid = new Set<LaterId>();
/** 遠くても、手が空いたときに組み立てる章 */
let early = new Set<LaterId>();
/** 全部そろえる（?hsAll=1） */
let all = false;
const waiters = new Map<LaterId, (() => void)[]>();
const subs = new Set<(id: LaterId) => void>();

const stamp = () => performance.now();
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let io: IntersectionObserver | null = null;
let io2: IntersectionObserver | null = null;
/** 段取りが動いているか（ひみつのホームを開いているあいだ） */
let running = false;
/** いま組み立てている章 */
let busy: LaterId | null = null;
let timer = 0;
/** メニューなどから飛んでいる途中（通りすぎる章は組み立てない） */
let jumping = 0;
/** 飛んだ回数（つづけて飛んだら、前の行き先には合わせない） */
let jumpNo = 0;
let lastScroll = -1e9;
let lastInput = -1e9;
/** 画面を動かしそうな操作（ホイール・指・キー）をした時刻 */
let lastAct = -1e9;
/** v0.49.0：段取りが自分で画面を動かした時刻（遊び場のメニューの［メニュー］が、人の動きとまちがえないように） */
let lastAuto = -1e9;
/** 手が空いたときの組み立てを始めてよい時刻 */
let idleFrom = Infinity;

/** 開いてから、手が空いたときの組み立てを始めるまで */
const IDLE_AFTER = 1600;
/** 1 つ組み立ててから、次まで */
const GAP_MS = 60;
/** 読みこみを待つ長さ（これより長ければ、ほかの章を先に） */
const SLOW_MS = 6000;
/** 章の下のはしがこれより上（画面の上の帯のあたり）なら、通りすぎた章 */
const PASSED = 100;
/** ぜんぶそろってから、ずれを合わせるのをやめるまで（字の形が届くのを待つ） */
const KEEP_MS = 4000;
/** 近づいたとみなす広さ・少し先とみなす広さ（画面の高さに対して） */
const MARGIN = "120% 0px";
const MARGIN2 = "400% 0px";

/** 手が空いているか */
function quiet() {
  const now = stamp();
  return document.visibilityState === "visible" && !jumping && now - lastScroll > 260 && now - lastInput > 900 && !document.querySelector(".hs-open");
}

const offline = () => navigator.onLine === false;
const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

function whenIdle(f: () => void) {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(f, { timeout: 2000 });
  else window.setTimeout(f, 90);
}

/** 画面にいちばん近い章 */
function nearest(ids: LaterId[]): LaterId | null {
  const vh = window.innerHeight;
  let best: LaterId | null = null;
  let bestD = Infinity;
  for (const id of ids) {
    const s = slots.get(id);
    if (!s) continue;
    const r = s.el.getBoundingClientRect();
    const d = r.top > vh ? r.top - vh : r.bottom < 0 ? -r.bottom : 0;
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

/** これから組み立てる章（読みこめなかった章・時間がかかっている章は、のぞく） */
const waiting = () => [...slots.keys()].filter((id) => !failed.has(id) && !slow.has(id));
/** その中で、手が空いたときに組み立ててよい章 */
const soon = () => waiting().filter((id) => all || mid.has(id) || early.has(id));

function later(ms: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(pump, ms);
}

/** 次に組み立てる章を決めて、1 つ組み立てる */
function pump() {
  window.clearTimeout(timer);
  // 電波がもどったら（online）、また動く
  if (!running || busy || offline()) return;
  const rest = waiting();
  if (!rest.length) {
    if (!slow.size) mark();
    return;
  }
  // 1. 近づいた章
  if (!jumping) {
    const n = nearest(rest.filter((id) => near.has(id)));
    if (n) {
      void build(n, false);
      return;
    }
  }
  // 2. 手が空いたとき（少し先の章・知らせのある章）。無ければ、近づくまで待つ
  if (saveData() || !soon().length) return;
  const now = stamp();
  if (now < idleFrom) {
    if (idleFrom !== Infinity) later(idleFrom - now + 20);
    return;
  }
  if (!quiet()) {
    later(300);
    return;
  }
  whenIdle(() => {
    if (!running || busy || offline()) return;
    if (!quiet()) {
      later(300);
      return;
    }
    const n = nearest(soon());
    if (n) void build(n, false);
  });
}

/** ぜんぶそろった印 */
function mark() {
  if (!running) return;
  document.documentElement.dataset.hsLater = failed.size ? "part" : "done";
  if (!failed.size) {
    window.clearTimeout(keepT);
    keepT = window.setTimeout(unkeep, KEEP_MS);
  }
}

/* ───── 見ている所を動かさない（上のほうの高さが変わった分だけ、画面を動かす） ───── */

let ro: ResizeObserver | null = null;
let mo: MutationObserver | null = null;
let keepT = 0;
/** 章（見出しの id。無ければ部品そのもの）ごとの、いまの高さ。仮の章から本物に入れかわっても、同じ章として比べる */
let heights = new Map<string | Element, number>();
const keyOf = (el: Element) => el.getAttribute("aria-labelledby") ?? el;

/** 画面を動かす（動かしている最中は、小さなずれは合わせない＝iPhone の、はじいたあとの動きを止めないように） */
function shift(d: number) {
  if (Math.abs(d) >= (stamp() - lastScroll < 120 ? 24 : 0.5)) {
    lastAuto = stamp();
    window.scrollBy({ top: d, behavior: "auto" });
  }
}
/** 高さが変わった（描く前に呼ばれる）：画面の上へ通りすぎた章の、増えた・減った分だけ動かす（見えている章は、上のはしを動かさない） */
function onSizes(es: ResizeObserverEntry[]) {
  const list = es.map((e) => ({ el: e.target, r: e.target.getBoundingClientRect() })).filter((x) => x.el.isConnected).sort((x, y) => x.r.top - y.r.top);
  let above = 0;
  let move = 0;
  for (const { el, r } of list) {
    const k = keyOf(el);
    const d = r.height - (heights.get(k) ?? r.height);
    heights.set(k, r.height);
    if (!d) continue;
    // 変わる前の、下のはし（同じときに変わった、上の分も引く）
    if (r.bottom - above - d <= PASSED) move += d;
    above += d;
  }
  shift(move);
}
/** 仮の章から本物に入れかわった（その場で合わせる。onSizes は、あとから変わった分） */
export function swapped(id: LaterId) {
  const el = document.getElementById(`${id}-h`)?.closest("section");
  const was = heights.get(`${id}-h`);
  if (!ro || !el || was === undefined) return;
  const r = el.getBoundingClientRect();
  const d = r.height - was;
  heights.set(`${id}-h`, r.height);
  if (r.bottom - d <= PASSED) shift(d);
}
/** 合わせはじめる（はじめの入れかえの直前から） */
function keep() {
  window.clearTimeout(keepT);
  const main = document.querySelector("main");
  if (ro || !running || !main || typeof ResizeObserver === "undefined") return;
  document.body.style.setProperty("overflow-anchor", "none");
  const obs = new ResizeObserver(onSizes);
  ro = obs;
  heights = new Map();
  const watch = (n: Node) => {
    if (!(n instanceof HTMLElement) || !n.matches("section, nav, div")) return;
    if (getComputedStyle(n).position === "fixed") return;
    if (!heights.has(keyOf(n))) heights.set(keyOf(n), n.getBoundingClientRect().height);
    obs.observe(n, { box: "border-box" });
  };
  [...main.children].forEach(watch);
  mo = new MutationObserver((ms) => {
    for (const m of ms) {
      m.removedNodes.forEach((n) => n instanceof Element && obs.unobserve(n));
      m.addedNodes.forEach(watch);
    }
  });
  mo.observe(main, { childList: true });
}
function unkeep() {
  window.clearTimeout(keepT);
  ro?.disconnect();
  mo?.disconnect();
  ro = null;
  mo = null;
  heights = new Map();
  document.body.style.removeProperty("overflow-anchor");
}

/** 1 つ組み立てる（組み立て終わるか、読みこめなかったら終わる）。電波が切れているときは、もどってから */
function build(id: LaterId, urgent: boolean): Promise<void> {
  const s = slots.get(id);
  if (!s) return Promise.resolve();
  const p = new Promise<void>((ok) => {
    const list = waiters.get(id) ?? [];
    list.push(ok);
    waiters.set(id, list);
  });
  if (offline()) return p;
  if (!urgent) {
    busy = id;
    window.setTimeout(() => {
      if (busy !== id) return;
      slow.add(id);
      busy = null;
      later(0);
    }, SLOW_MS);
  }
  s.load().then(
    () => {
      // ここからは、ずれを自分で合わせる（はじめの入れかえまでは、ブラウザに任せる＝上のほうの札などが出てのずれ）
      keep();
      // 読みこんでいるあいだに作り直されていたら、新しい方に入れる
      (slots.get(id) ?? s).put(urgent);
    },
    () => {
      failed.add(id);
      slow.delete(id);
      (slots.get(id) ?? s).fail();
      settle(id);
    },
  );
  return p;
}

/** 待っている人へ知らせて、次へ */
function settle(id: LaterId) {
  if (busy === id) busy = null;
  const list = waiters.get(id);
  waiters.delete(id);
  list?.forEach((f) => f());
  later(GAP_MS);
}

/* ───── 部品（secret-later.tsx）から呼ぶ ───── */

/** 仮の章を登録する（もどり値で、やめる） */
export function register(s: Slot): () => void {
  slots.set(s.id, s);
  io?.observe(s.el);
  io2?.observe(s.el);
  if (running) later(0);
  return () => {
    if (slots.get(s.id) === s) slots.delete(s.id);
    near.delete(s.id);
    mid.delete(s.id);
    io?.unobserve(s.el);
    io2?.unobserve(s.el);
  };
}

/** 章が組み立った（中身の用意も終わった） */
export function built(id: LaterId) {
  slots.delete(id);
  near.delete(id);
  mid.delete(id);
  failed.delete(id);
  slow.delete(id);
  settle(id);
  for (const f of subs) f(id);
}

/** 入れかえのあと：仮の章の見出しを選んでいたら（メニューから飛んだ など）、本物の見出しを選び直す */
export function refocus(id: LaterId) {
  const h = document.getElementById(`${id}-h`);
  if (!h) return;
  if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
  h.focus({ preventScroll: true });
}

/* ───── 読みこみ直したとき・# のリンクで開いたとき ───── */

/** 見ていた所（章の見出しの id と、章の上のはしの位置）。読みこみ直しても、同じ所にもどす（仮の章の高さは、だいたいなので） */
const POS_KEY = "muchu-later-pos";
const LINE = 120;

function savePos() {
  try {
    const sec = [...document.querySelectorAll<HTMLElement>("main > section[aria-labelledby]")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.top <= LINE && r.bottom > LINE;
    });
    if (window.scrollY < 300 || !sec) window.sessionStorage.removeItem(POS_KEY);
    else window.sessionStorage.setItem(POS_KEY, JSON.stringify({ h: sec.getAttribute("aria-labelledby"), off: Math.round(sec.getBoundingClientRect().top) }));
  } catch {
    /* 残せないブラウザでは、ブラウザの「元の所へ」に任せる */
  }
}

/** # の行き先が 章の見出しなら、組み立てて 合わせる */
function toHash() {
  const hid = decodeURIComponent(location.hash.slice(1));
  if (/^hs-[a-z]+-h$/.test(hid) && document.getElementById(hid)) goTo(hid, true);
}

/**
 * 画面の中の「戻る」「進む」。v0.52.0：下の タブの「ゲーム」の ページと 行き来するので、
 * ひみつのホームから 出るときに 見ていた所を 残し、もどってきたら そこへ（# の 章へ 飛ばない）。
 * 印を つけるのは、ページが 入れかわる 前：移動の 前の 合図（navigate。使えるブラウザ）と、popstate を いちばん先に（capture）。
 * （popstate は、Next.js が その場で 次の ページを 描くので、ふつうに 待つと 間に合わない）
 */
let popAt = -Infinity;
let popHref = "";
let popSaved = false;
let homePath = "";
const SECS = "main > section[aria-labelledby]";
function traversing(to: string) {
  popAt = stamp();
  popHref = to;
  // ひみつのホームから 出る：いま 見ている所を 残す（章が 画面に のこって いる ときだけ）
  try {
    if (running && new URL(to).pathname !== homePath && document.querySelector(SECS)) {
      savePos();
      popSaved = true;
    }
  } catch {
    /* 残せないときは、そのまま */
  }
}
if (typeof window !== "undefined") {
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener("navigate", (e) => {
    const ev = e as Event & { navigationType?: string; destination?: { url?: string } };
    if (ev.navigationType === "traverse" && ev.destination?.url) traversing(ev.destination.url);
  });
  window.addEventListener(
    "popstate",
    () => {
      // 移動の 前の 合図で 印を つけて あれば、そのまま
      if (popHref === location.href && stamp() - popAt < 2_000) return;
      traversing(location.href);
    },
    true,
  );
}

/** ひみつのホームから、画面の中で ほかの ページへ 移る とき（章が 画面から 外れる 前に 呼ぶ＝secret-later.tsx の LaterLeave） */
export function leaving() {
  if (!running) return;
  // 「戻る」「進む」で 出たときは、popstate で 残してある（いまは もう 行き先の 位置かも しれないので、残し直さない）
  if (popSaved) {
    popSaved = false;
    return;
  }
  savePos();
}

/** 見ていた所（POS_KEY）へ もどす。人が先に動かしていたら、しない。waitLoad：ブラウザが 元の所へ もどす（読みこみ終わるころ）のを 待つ */
function restorePos(waitLoad: boolean) {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(POS_KEY) ?? "null") as { h?: unknown; off?: unknown } | null;
    if (!v || typeof v.h !== "string" || typeof v.off !== "number") return;
    const { h, off } = v as { h: string; off: number };
    let mine = true;
    const touched = () => {
      mine = false;
    };
    const opt = { passive: true, capture: true, once: true } as const;
    const evs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    evs.forEach((e) => window.addEventListener(e, touched, opt));
    const back = () => {
      const sec = document.getElementById(h)?.closest("section");
      if (!mine || !sec) return;
      const d = sec.getBoundingClientRect().top - off;
      if (Math.abs(d) > 2) {
        lastAuto = stamp();
        window.scrollBy({ top: d, behavior: "auto" });
      }
    };
    const go = () => {
      back();
      void openSection(h.replace(/-h$/, "")).then(() => {
        back();
        window.setTimeout(() => {
          back();
          evs.forEach((e) => window.removeEventListener(e, touched, opt));
        }, 400);
      });
    };
    if (!waitLoad || document.readyState === "complete") go();
    else window.addEventListener("load", () => window.setTimeout(go, 60), { once: true });
  } catch {
    /* 合わせられないときは、そのまま */
  }
}

/**
 * このページを読みこんだとき。読みこみ直したら、見ていた所へ。
 * v0.52.0（2026-12-15 ユーザー「新しく真ん中の予定をゲームに変更して見やすさを上げよっか」）：ほかのページから画面の中で移ってきたとき
 * （下の タブの「ゲーム」の ページの「/#hs-xx-h」など）も、# の行き先の章へ。# が なければ、何もしない。
 * 画面の中の「戻る」「進む」で もどってきたときは、# より 見ていた所
 */
let placed = false;
function place() {
  const first = !placed;
  placed = true;
  homePath = location.pathname;
  if (!first && popHref === location.href && stamp() - popAt < 10_000) {
    restorePos(false);
    return;
  }
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  let here = false;
  try {
    here = first && !!nav && new URL(nav.name).pathname === location.pathname;
  } catch {
    here = false;
  }
  if (!here || !nav) {
    toHash();
    return;
  }
  // # のリンクで開いた：行き先の章を組み立てて、合わせ直す（上のほうの札などが あとから出て、ずれるため）
  if (nav.type === "navigate") toHash();
  // 読みこみ直した：見ていた所へ（ブラウザが元の所へもどすのは、読みこみ終わるころ。そのあとで合わせる）
  else restorePos(true);
}

/** 段取りを始める（ひみつのホームに 1 つ。もどり値で、やめる）。wants は、遠くても手が空いたときに組み立てる章 */
export function startLater(wants: readonly LaterId[] = []): () => void {
  running = true;
  early = new Set(wants);
  delete document.documentElement.dataset.hsLater;
  idleFrom = stamp() + IDLE_AFTER;
  all = new URLSearchParams(location.search).has("hsAll");
  if (typeof IntersectionObserver === "undefined") {
    // 見張れないブラウザでは、順に全部
    all = true;
  } else {
    const watch = (set: Set<LaterId>, rootMargin: string) =>
      new IntersectionObserver(
        (es) => {
          for (const e of es) {
            const id = (e.target as HTMLElement).dataset.lz;
            if (!id || !isLaterId(id)) continue;
            if (e.isIntersecting) set.add(id);
            else set.delete(id);
          }
          if (set.size) later(0);
        },
        { rootMargin },
      );
    io = watch(near, MARGIN);
    io2 = watch(mid, MARGIN2);
    for (const s of slots.values()) {
      io.observe(s.el);
      io2.observe(s.el);
    }
  }
  const onScroll = () => {
    lastScroll = stamp();
  };
  const onInput = () => {
    lastInput = stamp();
  };
  const onAct = () => {
    lastInput = stamp();
    lastAct = lastInput;
  };
  // 章へのリンク（メニュー・きょうのおねがい）に指をおいたら、もう読みこみはじめる（はなしたときに、すぐ組み立つように）
  const onDown = (e: PointerEvent) => {
    onAct();
    const a = (e.target as Element | null)?.closest?.('a[href^="#hs-"]');
    const id = a?.getAttribute("href")?.slice(1).replace(/-h$/, "") ?? "";
    if (isLaterId(id) && !offline()) void slots.get(id)?.load().catch(() => {});
  };
  const onVis = () => {
    if (document.visibilityState === "visible") later(200);
    else savePos();
  };
  // 届いたオルゴールの曲（#box=…）：オルゴールの章をすぐに組み立てる（中で # を読む）
  const onHash = () => {
    if (/(?:^#|&)box=/.test(location.hash)) void build("hs-mb", true);
  };
  // 電波がもどった：待っていた章を先に、あとは順に
  const onOnline = () => {
    for (const id of [...waiters.keys()]) if (slots.has(id) && !failed.has(id)) void build(id, true);
    later(0);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true, capture: true });
  window.addEventListener("pointermove", onInput, { passive: true, capture: true });
  window.addEventListener("keydown", onAct, true);
  window.addEventListener("wheel", onAct, { passive: true, capture: true });
  window.addEventListener("touchstart", onAct, { passive: true, capture: true });
  window.addEventListener("hashchange", onHash);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", savePos);
  place();
  onHash();
  later(0);
  // 手元（next dev）で確かめるときだけ
  if (process.env.NODE_ENV !== "production") (window as unknown as { __muchuLater?: unknown }).__muchuLater = () => ({ keep: !!ro, n: heights.size, waiting: waiting(), busy, jumping, slow: [...slow], failed: [...failed] });
  return () => {
    running = false;
    window.clearTimeout(timer);
    io?.disconnect();
    io2?.disconnect();
    io = null;
    io2 = null;
    near.clear();
    mid.clear();
    failed.clear();
    slow.clear();
    busy = null;
    jumping = 0;
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointermove", onInput, true);
    window.removeEventListener("keydown", onAct, true);
    window.removeEventListener("wheel", onAct, true);
    window.removeEventListener("touchstart", onAct, true);
    window.removeEventListener("hashchange", onHash);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("pagehide", savePos);
    unkeep();
    delete document.documentElement.dataset.hsLater;
  };
}

/* ───── ほかの章・メニューから呼ぶ ───── */

/** 章が組み立ったときに呼ばれる（しろをさがせ など） */
export function onBuilt(f: (id: LaterId) => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

/** その章（hs-rh など）を組み立てて、終わるのを待つ。もう組み立ててあれば、すぐ終わる */
export function openSection(id: string): Promise<void> {
  return isLaterId(id) && slots.has(id) ? build(id, true) : Promise.resolve();
}

/** 章の見出しへ動かして、読み上げ・キーボードの人のために、そこへ移る（見出しは押せるものではないので、tabindex を一時的に） */
function scrollToEl(el: HTMLElement, instant = false) {
  lastAuto = stamp();
  el.scrollIntoView({ behavior: instant || reduced() ? "auto" : "smooth", block: "start" });
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/** 画面の動きが止まるまで待つ（人がとちゅうで動かしたら、ok は false） */
function whenStill(cb: (ok: boolean) => void) {
  let last = window.scrollY;
  let still = 0;
  let n = 0;
  let mine = true;
  const touched = () => {
    mine = false;
  };
  const opt = { passive: true, capture: true } as const;
  const evs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const t0 = window.setTimeout(() => evs.forEach((e) => window.addEventListener(e, touched, opt)), 0);
  const tick = () => {
    const y = window.scrollY;
    still = Math.abs(y - last) < 1 ? still + 1 : 0;
    last = y;
    if (mine && still < 3 && ++n < 60) {
      window.setTimeout(tick, 60);
      return;
    }
    window.clearTimeout(t0);
    evs.forEach((e) => window.removeEventListener(e, touched, opt));
    cb(mine);
  };
  window.setTimeout(tick, 120);
}

/** v0.49.0：人ではなく段取りが画面を動かしている最中か（飛んでいる途中と、自分で動かした直後の 1.2 秒） */
export function autoScrolling(): boolean {
  return jumping > 0 || stamp() - lastAuto < 1200;
}

/**
 * 見出し（id）の所まで動かす（アドレスに # を足さない）。遊び場のメニュー・きょうのおねがい・オルゴールと夢中リズムの行き来・みくじの［この色で描く］。
 * 行き先の章は、すぐに組み立てる。通りすぎる章は、止まってから
 */
export function goTo(hid: string, instant = false) {
  const el = document.getElementById(hid);
  if (!el) return;
  jumping++;
  const no = ++jumpNo;
  void openSection(hid.replace(/-h$/, ""));
  scrollToEl(el, instant);
  // 見出しが、上の帯の下に来ていなければ、合わせる（動いているあいだに上の章が組み立った・字の形が届いた など）
  const fix = () => {
    const h = document.getElementById(hid);
    if (!h) return;
    const want = parseFloat(getComputedStyle(h).scrollMarginTop) + (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
    const off = h.getBoundingClientRect().top - want;
    const atEnd = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2;
    if (Math.abs(off) > 4 && !(atEnd && off > 0)) {
      lastAuto = stamp();
      h.scrollIntoView({ behavior: "auto", block: "start" });
    }
  };
  whenStill((mine) => {
    jumping = Math.max(0, jumping - 1);
    later(0);
    if (!mine || no !== jumpNo) return;
    fix();
    // 少しあとにも見直す（人が動かしていない・ほかの所へ飛んでいないときだけ）
    const t = stamp();
    for (const ms of [350, 1000]) window.setTimeout(() => lastAct < t && no === jumpNo && running && fix(), ms);
  });
}
