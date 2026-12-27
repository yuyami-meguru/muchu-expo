import { cookies } from "next/headers";
import { Suspense } from "react";
import { SiteAlertBar } from "@/components/live/live-parts";
import { LiveProvider } from "@/components/live/live-provider";
import { SignalBanner } from "@/components/live/signal-banner";
import { SwRegister } from "@/components/live/sw-register";
import { PublicShell, publicFooter, publicNav } from "@/components/shell";
import { homeNow, isSecretTime, jstDay } from "@/lib/home-now";
import { EMPTY_LIVE, liveOf, type Live } from "@/lib/live";
import { loadPublicOps } from "@/lib/ops-server";
import { NY_OFF_COOKIE, nyPhaseOf } from "@/lib/oshogatsu";
import { radioShown } from "@/lib/radio-shop";
import { loadAll } from "@/lib/store";
import { NavPending } from "./_components/nav-pending";
import "./public.css";

// お客さん側の共通の枠。はじめの「いまの様子」をサーバーで入れておき、そのあとは画面が読み直す（開催中は 15 秒ごと。間隔は時期で変わる：ops.ts の LIVE_TIMING）
// 電波の備え：サービスワーカー（本番だけ）で一度開いたページを保存し、電波が弱いときは上に帯を出す
// 上の帯のすぐ下には、全体の帯（雨・急ぎ）と電波の帯を出す（本文を下へ押す形）
// 画面を移るあいだは NavPending が上に細い帯を出す（押したのに何も変わらない、をなくす）
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // 保存先が一時的に読めなくても、枠（ご案内・地図など）は出す。いまの様子は読めしだい画面の側で入る
  let initial: Live = EMPTY_LIVE;
  // 校内ラジオを出しているか（読めないときは出さない）。いちばん下の案内の「校内ラジオ」に使う
  let radioOn = false;
  try {
    const [data, { ops, radio }] = await Promise.all([loadAll(), loadPublicOps()]);
    initial = liveOf(data, radio, ops);
    radioOn = radioShown(data.shops);
  } catch (e) {
    console.error("いまの様子を読めませんでした", e);
  }
  // v0.52.0：ひみつのホームの ころ（11/29 から）は、下の タブの まんなかを「ゲーム」に（nav-items.ts の publicNav）
  const now = await homeNow();
  const secret = isSecretTime(now);
  // v0.54.0：お正月（1/1〜7）は、上の帯の下のふちを紅白に（かざりを しまった 人には 出さない。ひみつのホームでは oshogatsu-core.tsx が つけはずしする）
  const festive = secret && nyPhaseOf(jstDay(now)) === "shogatsu" && (await cookies()).get(NY_OFF_COOKIE)?.value !== "1";
  return (
    <LiveProvider initial={initial}>
      <SwRegister />
      <Suspense fallback={null}>
        <NavPending />
      </Suspense>
      <PublicShell
        festive={festive}
        items={publicNav(secret)}
        footer={publicFooter(radioOn, secret)}
        top={
          <>
            <SiteAlertBar />
            <SignalBanner />
          </>
        }
      >
        {children}
      </PublicShell>
    </LiveProvider>
  );
}
