"use client";

/*
 * v0.50.0（2026-12-10 ユーザー「20 周目も足す」）：しかけ 2 つ。
 * - ロケット しろ（roket。hidden）：ページの いちばん下（のこり 400px まで）から、1.6 秒の うちに いちばん上（120px まで）へ もどると、
 *   しろが 8 色の けむりを出して、下から上へ とんでいく（スマホの 上の はしを たたいて 上へ もどるのも、これ）。
 *   メニューの［メニュー］や、メニューから飛んだときの 自動の動き（secret-later-core.ts の autoScrolling）では 起きない。30 秒に 1 回まで
 * - ぜんぶ まわった（zenbu）：遊び場の メニューに ある 行き先の 章を、ぜんぶ 見に行くと（章が 画面の 半分か、章の 半分が 見えたら「見た」）。
 *   見た 章は その端末だけに 残す（localStorage の muchu-zenbu：{ v: 1, seen: ["hs-kc", …] }）。メニューの 行き先は そのときの もの（12 月は「12 月の まど」も）
 * 動きを減らす設定の人には、知らせと、ひみつだけ。手元（next dev）だけ：window.__muchuShikake50.roket() / .zenbu() / .seen()
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { autoScrolling } from "./secret-later-core";
import { playNote } from "./secret-sound";
import { emit, getSaved, unlock } from "./secret-store";
import "../secret-shikake50.css";

const stamp = () => performance.now();
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** いちばん下・いちばん上と みなす はば */
const BOTTOM_PX = 400;
const TOP_PX = 120;
/** 下から上まで、この あいだに */
const ROKET_WITHIN_MS = 1600;
const ROKET_GAP_MS = 30_000;
const ROKET_MS = 2200;
/** 見た 章を しらべる 間かく */
const LOOK_MS = 400;
const KEY = "muchu-zenbu";

function readSeen(): Set<string> {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as { seen?: unknown }) : null;
    const list = v && Array.isArray(v.seen) ? v.seen.filter((x): x is string => typeof x === "string" && /^hs-[a-z]+$/.test(x)) : [];
    return new Set(list.slice(0, 200));
  } catch {
    return new Set();
  }
}
function writeSeen(seen: Set<string>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, seen: [...seen] }));
  } catch {
    /* 残せなくても、この 読みこみの あいだは 数える */
  }
}
/** メニューに ある 行き先（hs-kc など） */
function targets(): string[] {
  return [...document.querySelectorAll<HTMLAnchorElement>('.hs-menu a[href^="#hs-"]')].map((a) => (a.getAttribute("href") ?? "").slice(1).replace(/-h$/, "")).filter((x) => /^hs-[a-z]+$/.test(x));
}

export function SecretShikake50() {
  const [roket, setRoket] = useState(0);

  useEffect(() => {
    /* ───── ロケット しろ ───── */
    let bottomAt = -Infinity;
    let lastRoket = -Infinity;
    let hideT = 0;
    const fly = () => {
      const now = stamp();
      if (now - lastRoket < ROKET_GAP_MS) return;
      lastRoket = now;
      emit({ type: "toast", title: "しろ ロケット、はっしゃ！", sub: "いちばん 下から、いっきに 上まで！", color: "#e2453c" });
      unlock("roket");
      if (getSaved().sound) [0, 2, 4, 5, 7, 9, 11, 12].forEach((n, i) => playNote({ n, kind: "chip", v: 0.22 }, undefined, undefined, i * 0.06));
      if (reduced()) return;
      setRoket((r) => r + 1);
      window.clearTimeout(hideT);
      hideT = window.setTimeout(() => setRoket(0), ROKET_MS);
    };

    /* ───── ぜんぶ まわった ───── */
    const seen = readSeen();
    let done = false;
    let lookT = 0;
    const look = () => {
      lookT = 0;
      if (done) return;
      const vh = window.innerHeight;
      const list = targets();
      let added = false;
      for (const id of list) {
        if (seen.has(id)) continue;
        const sec = document.getElementById(`${id}-h`)?.closest("section, nav");
        if (!sec) continue;
        const r = sec.getBoundingClientRect();
        const vis = Math.min(r.bottom, vh) - Math.max(r.top, 0);
        if (vis > 0 && vis >= Math.min(vh * 0.5, r.height * 0.5)) {
          seen.add(id);
          added = true;
        }
      }
      if (added) writeSeen(seen);
      if (list.length > 10 && list.every((id) => seen.has(id))) {
        done = true;
        emit({ type: "toast", title: "ぜんぶの 章を まわった！", sub: `${list.length} この 遊び場、ぜんぶ 見たよ`, color: "#5fbe85" });
        unlock("zenbu");
      }
    };

    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (y >= max - BOTTOM_PX) bottomAt = stamp();
      else if (y <= TOP_PX && stamp() - bottomAt < ROKET_WITHIN_MS && !autoScrolling()) {
        bottomAt = -Infinity;
        fly();
      }
      if (!lookT && !done) lookT = window.setTimeout(look, LOOK_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const first = window.setTimeout(look, 2500);

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __muchuShikake50?: unknown }).__muchuShikake50 = {
        roket: () => {
          lastRoket = -Infinity;
          fly();
        },
        zenbu: () => {
          targets().forEach((id) => seen.add(id));
          writeSeen(seen);
          look();
        },
        seen: () => ({ seen: seen.size, of: targets().length }),
      };
    }
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(hideT);
      window.clearTimeout(lookT);
      window.clearTimeout(first);
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuShikake50?: unknown }).__muchuShikake50;
    };
  }, []);

  if (!roket) return null;
  return createPortal(
    <div key={roket} className="hs-roket" aria-hidden="true">
      <span className="hs-roket-trail" />
      <Sprite name="shiro" size={64} className="hs-roket-kid" />
    </div>,
    document.body,
  );
}
