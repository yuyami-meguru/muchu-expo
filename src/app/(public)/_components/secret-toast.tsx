"use client";

import { useEffect, useState } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { on } from "./secret-store";

/*
 * ひみつのホームの小さな知らせ（「ひみつを見つけた！」など）。画面の下（下のメニューの上）に 3 秒ほど出す。
 * 続けて来たときは、順番に出す（3 つまで並べる）。演出（白紙）が出ているあいだは待って、終わってから出す（演出のじゃまをしない）。読み上げにも伝える
 */
type Toast = { key: number; title: string; sub?: string; color?: string };
const SHOW = 3200;

export function SecretToast() {
  const [list, setList] = useState<Toast[]>([]);

  useEffect(() => {
    let n = 0;
    let waiting: Toast[] = [];
    let poll = 0;
    const show = (t: Toast) => {
      setList((l) => [...l.slice(-2), t]);
      window.setTimeout(() => setList((l) => l.filter((x) => x.key !== t.key)), SHOW);
    };
    const flush = () => {
      if (document.querySelector(".hs-open")) return;
      window.clearInterval(poll);
      poll = 0;
      const out = waiting;
      waiting = [];
      out.forEach((t, i) => window.setTimeout(() => show(t), i * 350));
    };
    const off = on((e) => {
      if (e.type !== "toast") return;
      const t = { key: ++n, title: e.title, sub: e.sub, color: e.color };
      if (!document.querySelector(".hs-open")) return show(t);
      waiting.push(t);
      if (!poll) poll = window.setInterval(flush, 400);
    });
    return () => {
      off();
      window.clearInterval(poll);
    };
  }, []);

  return (
    <div className="hs-toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <p key={t.key} className="hs-toast" style={t.color ? { borderColor: t.color } : undefined}>
          <Sprite name="sparkle" size={22} />
          <span>
            <b>{t.title}</b>
            {t.sub && <small>{t.sub}</small>}
          </span>
        </p>
      ))}
    </div>
  );
}
