import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { homeNow, isSecretTime } from "@/lib/home-now";
import { NY_OFF_COOKIE } from "@/lib/oshogatsu";
import { ITEMS } from "../_components/secret-menu-data";
import { GamesList } from "./games-list";
import "./games.css";

export const metadata: Metadata = { title: "ゲーム" };
// 12 月の まど・NEW の 札は 日づけで 変わるので、いつも その場で 描く
export const dynamic = "force-dynamic";

/**
 * ゲーム（v0.52.0。2026-12-15 ユーザー「新しく真ん中の予定をゲームに変更して見やすさを上げよっか」）。
 * 下の タブの まんなか（ひみつのホームの ころ。それまでは「予定」＝タイムテーブル）。
 * ひみつのホームの 遊びを、なかま（しろ・うごく・考える・つくる・音・そのほか）ごとに、絵と 名前と 1 文の 説明で 大きく 並べる。
 * 押すと、ホームの その 遊びへ（/#hs-xx-h。ホームは 画面の中で 移ってきても、その 章を 組み立てて 合わせる＝secret-later-core.ts の place）。
 * ひみつのホームの ころ（11/29 から）だけ。それより 前は ホームへ
 */
export default async function GamesPage() {
  const now = await homeNow();
  if (!isSecretTime(now)) redirect("/");
  // 日本時間の 日づけ（12 月の まどは 12 月の あいだだけ＝secret-home.tsx と 同じ。NEW の 札の 見はじめにも 使う）
  const jst = new Date(now + 9 * 3_600_000);
  const advent = jst.getUTCMonth() === 11;
  const day = jst.toISOString().slice(0, 10);
  const total = ITEMS.length + (advent ? 1 : 0);
  // v0.54.0：お正月の かざりを しまって いる 人には、「お正月の あそび」の 帯も 出さない
  const nyOff = (await cookies()).get(NY_OFF_COOKIE)?.value === "1";
  return (
    <div className="gm-wrap">
      <header className="gm-head">
        <p className="gm-eyebrow" aria-hidden="true">
          GAMES
        </p>
        <h1 className="gm-h1">ゲーム</h1>
        <p className="gm-lead">
          <span className="keep">ひみつのホームの 遊びが、</span>
          <span className="keep">{`ぜんぶで ${total} こ。`}</span> <span className="keep">押すと、</span>
          <span className="keep">その 遊びの 所へ 行けます。</span> <span className="keep">ひみつを 見つけると、</span>
          <span className="keep">トロフィーが つきます。</span>
        </p>
      </header>
      <GamesList advent={advent} serverDay={day} nyOff={nyOff} />
    </div>
  );
}
