"use client";

/*
 * その端末の日づけ（v0.45.0 で secret-mission.tsx から分けた。メニュー・きょうのおねがい・12 月のまど・しろをさがせ・行事の日…）
 */
import { useSyncExternalStore } from "react";
import { todayKey } from "./secret-store";

/* 夜中の 0 時をこえたら（画面にもどったときも）、新しい日にかえる */
function subscribeDay(cb: () => void) {
  let t = 0;
  const arm = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    t = window.setTimeout(() => {
      cb();
      arm();
    }, next.getTime() - now.getTime());
  };
  arm();
  const vis = () => {
    if (document.visibilityState === "visible") cb();
  };
  document.addEventListener("visibilitychange", vis);
  return () => {
    window.clearTimeout(t);
    document.removeEventListener("visibilitychange", vis);
  };
}
const today = () => todayKey();
/** サーバーで描くときは ""（日づけはその端末の時計で決めるので、サーバーでは出さない）。v0.38.0：12 月のまどでも使う */
export const useDay = () => useSyncExternalStore(subscribeDay, today, () => "");
