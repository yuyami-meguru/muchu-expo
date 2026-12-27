import "server-only";
import { cookies } from "next/headers";
import { SECRET_FROM } from "./ops";

/**
 * いまの時刻（サーバーで描くとき）。手元（next dev）だけ、クッキー dev-now（日時の文字か、ミリ秒の数）で変えられる
 * （ひみつのホームや、下の タブの「ゲーム」を 前もって確かめるため。本番では読まない）。
 * v0.52.0 で (public)/page.tsx の homeNow から 分けた（枠の layout.tsx と ゲームの ページでも 使う）
 */
export async function homeNow(): Promise<number> {
  if (process.env.NODE_ENV !== "production") {
    const v = (await cookies()).get("dev-now")?.value ?? "";
    const t = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return Date.now();
}

/** 日本時間の 日づけ（YYYY-MM-DD） */
export const jstDay = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

/** ひみつのホームの ころ（開催日の 次の日 11/29 0:00 から）か */
export const isSecretTime = (now: number) => now >= SECRET_FROM;
