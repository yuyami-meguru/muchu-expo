"use client";

/*
 * お正月モードの 記録（v0.54.0）。その端末の localStorage（muchu-oshogatsu）にだけ 残す。年が かわると、はじめから。
 * - kazari：したくの あいだに 色を つけた かざり（oshogatsu-dana.tsx）
 * - toshi：もらった おとしだま（日 → えらんだ ふくろと、3 つの 中身。oshogatsu-panel.tsx）
 * - mochi：鏡びらきを した
 * 見本（/?oshogatsu=…）の あいだは、べつの 入れ物（この 画面だけ。残さない）
 */
import { useCallback, useSyncExternalStore } from "react";

const KEY = "muchu-oshogatsu";
export const KAZARI = ["kado", "shime", "kagami", "hago", "eto"] as const;
export type KazariId = (typeof KAZARI)[number];
/** えらんだ ふくろ（0〜2）と、3 つの ふくろの 中身 */
export type Toshi = readonly [pick: number, a: number, b: number, c: number];
export type NySave = { y: number; kazari: readonly KazariId[]; toshi: Readonly<Record<number, Toshi>>; mochi: boolean };

const fresh = (y: number): NySave => ({ y, kazari: [], toshi: {}, mochi: false });
const SERVER = fresh(0);

let real: NySave | null = null;
let demo: NySave | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

const int = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
function load(y: number): NySave {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<NySave> | null;
    if (!v || v.y !== y) return fresh(y);
    const toshi: Record<number, Toshi> = {};
    for (const [k, t] of Object.entries(v.toshi ?? {})) {
      const d = Number(k);
      if (int(d, 1, 7) && Array.isArray(t) && t.length === 4 && int(t[0], 0, 2) && t.slice(1).every((n) => int(n, 1, 999))) toshi[d] = [t[0], t[1], t[2], t[3]];
    }
    return { y, kazari: KAZARI.filter((k) => Array.isArray(v.kazari) && v.kazari.includes(k)), toshi, mochi: v.mochi === true };
  } catch {
    return fresh(y);
  }
}
function read(y: number, pv: boolean): NySave {
  if (pv) {
    if (demo?.y !== y) demo = fresh(y);
    return demo;
  }
  if (real?.y !== y) real = load(y);
  return real;
}
function write(next: NySave, pv: boolean) {
  if (pv) demo = next;
  else {
    real = next;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* 残せない ブラウザでは、この 画面の あいだだけ */
    }
  }
  tell();
}
function subscribe(cb: () => void) {
  subs.add(cb);
  // ほかの タブで もらった・ぬった とき
  const other = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    real = null;
    cb();
  };
  window.addEventListener("storage", other);
  return () => {
    subs.delete(cb);
    window.removeEventListener("storage", other);
  };
}

/**
 * お正月の 記録（year：むかえる 年。pv：見本の あいだ）。書くときは、いまの 記録から つぎを つくる
 * （ほかの タブで 先に もらって いたら 二重に もらえないように、書く 直前に 読み直した ものを わたす）
 */
export function useNySave(year: number, pv: boolean): [NySave, (f: (now: NySave) => NySave) => void] {
  const save = useSyncExternalStore(subscribe, () => read(year, pv), () => SERVER);
  const set = useCallback(
    (f: (now: NySave) => NySave) => {
      if (!pv) real = null;
      const now = read(year, pv);
      const next = f(now);
      if (next !== now) write(next, pv);
      else tell();
    },
    [year, pv],
  );
  return [save, set];
}
