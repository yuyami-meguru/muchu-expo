import { cx } from "@/components/ui/cx";

export const AVERIX_URL = "https://www.averix.jp/";
/** サイト制作の表記「AVERIX（エンカレ祭実行委員会）」のかっこの中（2026-11-29 ユーザー「作成をAVERIX（エンカレ祭実行委員会）に変更しよう」） */
export const MADE_BY_GROUP = "エンカレ祭実行委員会";

/* eslint-disable @next/next/no-img-element */
function Pair({ white, className }: { white: boolean; className?: string }) {
  const sfx = white ? "-white" : "";
  return (
    <>
      <img className={cx("mx-madeby-mark", className)} src={`/brand/averix-mark${sfx}.svg`} alt="" width={33} height={26} />
      <img className={cx("mx-madeby-word", className)} src={`/brand/averix-word${sfx}.svg`} alt="" width={94} height={13} />
    </>
  );
}
/* eslint-enable @next/next/no-img-element */

/**
 * 「サイト制作：AVERIX（エンカレ祭実行委員会）」のクレジット。ロゴのあとに、かっこ書きで実行委員会の名前（せまい画面では次の行へ）。
 * tone="dark" は紺の帯の上（白いロゴ）、"auto" は画面の明るさに合わせて色つき／白を切りかえる。
 */
export function MadeBy({ tone = "dark", className }: { tone?: "dark" | "auto"; className?: string }) {
  return (
    <a className={cx("mx-madeby", `mx-madeby--${tone}`, className)} href={AVERIX_URL} target="_blank" rel="noopener noreferrer" aria-label={`サイト制作 AVERIX（${MADE_BY_GROUP}）。AVERIX のサイトへ（別の画面で開きます）`}>
      <span className="mx-madeby-k" aria-hidden="true">
        サイト制作
      </span>
      {tone === "dark" ? (
        <Pair white />
      ) : (
        <>
          <Pair white={false} className="mx-on-light" />
          <Pair white className="mx-on-dark" />
        </>
      )}
      <span className="mx-madeby-k" aria-hidden="true">
        （{MADE_BY_GROUP}）
      </span>
    </a>
  );
}
