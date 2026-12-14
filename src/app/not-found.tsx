import type { Metadata } from "next";
import { PublicShell, publicFooter, publicNav } from "@/components/shell";
import { homeNow, isSecretTime } from "@/lib/home-now";
import { NotFoundBody } from "./(public)/_components/not-found-body";
// お客さん側の枠の見た目（「文字を大きく」のボタンなど）は (public) の CSS にあるので、ここでも読む
import "./(public)/public.css";

export const metadata: Metadata = { title: "ページが見つかりません" };

/**
 * ページが見つからないとき（アドレスのまちがい・古いリンク）。お客さん側のページの中で見つからないときは (public)/not-found.tsx。
 * 迷わないよう、お客さん側と同じ枠（上の帯・下のタブ・いちばん下の帯）に入れて、ホームやマップへすぐ移れるようにする
 */
export default async function NotFound() {
  const secret = isSecretTime(await homeNow());
  return (
    // ここでは保存先を読まないので、校内ラジオを出しているかは分からない → 下の案内に「校内ラジオ」は出さない
    // v0.52.0：ひみつのホームの ころ（11/29 から）は、下の タブの まんなかが「ゲーム」（ほかの ページと 同じ）
    <PublicShell items={publicNav(secret)} footer={publicFooter(false, secret)}>
      <div style={{ minHeight: "60vh", display: "grid", placeItems: "center", padding: "40px 16px", textAlign: "center" }}>
        <NotFoundBody />
      </div>
    </PublicShell>
  );
}
