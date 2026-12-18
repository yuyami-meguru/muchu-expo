"use client";

/*
 * ゲームの ページの ★（おきにいり）と「さいきん あそんだ」（v0.53.0。2026-12-18 ユーザー「23 周目も足す」）。
 * この端末だけに 残す：localStorage の muchu-games { v: 1, fav: 章の id[]（押した順）, last: 章の id[]（新しい順） }
 * - fav：ゲームの ページ（games-list.tsx）の ☆ で 足す・外す
 * - last：ゲームの ページの カード・ホームの 遊び場の メニューから 行った とき と、その 遊びの おねがいが 数えられた とき（secret-store.ts の track）
 * ほかの 部品を 読みこまない（secret-store.ts からも 使うので、ぐるぐる 回らないように）
 */
import { useSyncExternalStore } from "react";

export type GamesMemo = { v: 1; fav: readonly string[]; last: readonly string[] };

const KEY = "muchu-games";
const EMPTY: GamesMemo = { v: 1, fav: [], last: [] };
const FAV_MAX = 40;
const LAST_MAX = 8;
const ID = /^hs-[a-z0-9]{1,12}$/;

const listeners = new Set<() => void>();
/** 残せない ブラウザ（プライベートなど）でも、開いている あいだは 覚えておく */
let memory: GamesMemo | null = null;
let cacheRaw: string | null = null;
let cache: GamesMemo = EMPTY;

const ids = (x: unknown, max: number): string[] => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string" && ID.test(s)))].slice(0, max) : []);

export function readGames(): GamesMemo {
  if (typeof window === "undefined") return EMPTY;
  if (memory) return memory;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === cacheRaw) return cache;
    const v = raw ? (JSON.parse(raw) as { fav?: unknown; last?: unknown } | null) : null;
    cache = v && typeof v === "object" ? { v: 1, fav: ids(v.fav, FAV_MAX), last: ids(v.last, LAST_MAX) } : EMPTY;
    cacheRaw = raw;
    return cache;
  } catch {
    return EMPTY;
  }
}

function write(next: GamesMemo) {
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(KEY, raw);
    cacheRaw = raw;
    cache = next;
    memory = null;
  } catch {
    memory = next;
  }
  listeners.forEach((f) => f());
}

/** "#hs-xx-h"・"hs-xx-h"・"hs-xx" の どれでも、章の id（hs-xx）に */
export const gameId = (href: string) => href.replace(/^\/?#/, "").replace(/-h$/, "");

/** ☆ を 押した（入れたら true・外したら false） */
export function toggleFav(href: string): boolean {
  const id = gameId(href);
  if (!ID.test(id)) return false;
  const m = readGames();
  const on = !m.fav.includes(id);
  write({ ...m, fav: on ? [...m.fav, id].slice(-FAV_MAX) : m.fav.filter((x) => x !== id) });
  return on;
}

/** その 遊びへ 行った・遊んだ（いちばん 前に。もう いちばん 前なら 何も しない） */
export function touchGame(href: string) {
  if (typeof window === "undefined") return;
  const id = gameId(href);
  if (!ID.test(id)) return;
  const m = readGames();
  if (m.last[0] === id) return;
  write({ ...m, last: [id, ...m.last.filter((x) => x !== id)].slice(0, LAST_MAX) });
}

function subscribe(f: () => void) {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** サーバーで 描く とき と、読みこんだ すぐは null（あとから 入れても 高さが 変わらない 所で 使う） */
export function useGames(): GamesMemo | null {
  return useSyncExternalStore<GamesMemo | null>(subscribe, readGames, () => null);
}
