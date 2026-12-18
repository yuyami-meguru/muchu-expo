"use client";

/*
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」）：かくれたしかけ「まいごの しろ」（maigo）の 1 つめ。
 * ない ページ（404）を ひらくと、まよった しろが いる。押すと「いっしょに かえろう」と 歩きだして、ホームへ。
 * ホームに ついたら secret-shikake53.tsx が「ただいま！」と むかえて、ひみつ（知らせる 道具が ホームに しか ないので）。
 * 目印は この タブだけ（sessionStorage の muchu-maigo）。ページを さがしている 人の じゃまを しないよう、絵 1 つと 短い ことばだけ
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sprite } from "@/components/pixel/sprites";
import "../lost-shiro.css";

const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
export const MAIGO_KEY = "muchu-maigo";
const WALK_MS = 1900;

export function LostShiro() {
  const router = useRouter();
  const [go, setGo] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    const t = timer;
    return () => window.clearTimeout(t.current);
  }, []);
  const take = () => {
    if (go) return;
    setGo(true);
    try {
      window.sessionStorage.setItem(MAIGO_KEY, "1");
    } catch {
      // 目印を 残せなくても、ホームへは 帰れる
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = window.setTimeout(() => router.push("/"), still ? 900 : WALK_MS);
  };
  return (
    <div className={go ? "nf-lost is-go" : "nf-lost"}>
      <p className="nf-lost-say" aria-hidden="true">
        {go ? "わーい、いっしょに かえろう！" : "ここ、どこ…？"}
      </p>
      <button type="button" className="nf-lost-btn" onClick={take} aria-disabled={go}>
        <Sprite name="shiro" size={92} />
        <span className="sr-only">まいごの しろと いっしょに、ホームへ かえる</span>
      </button>
      <p className="nf-lost-steps" aria-hidden="true">
        {COLORS.map((c, i) => (
          <i key={c} style={{ background: c, animationDelay: `${0.25 + i * 0.17}s` }} />
        ))}
      </p>
      <p className="sr-only" role="status">
        {go ? "しろと いっしょに、ホームへ かえります" : ""}
      </p>
    </div>
  );
}
