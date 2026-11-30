/*
 * 白紙のメッセージカードのことば（v0.34.0。サーバー＝page.tsx と画面の両方から読む）。
 * 2026-11-30 ユーザー「4 周目も足す」→ ことばと演出を選んでリンクで送ると、開いた人の白紙にそのことばが出てから演出が始まる。
 * 自由に書ける欄にはしない（学校の行事のサイトに、だれでも好きな文を出せないように。決まったことばから選ぶ）
 */
export const CARD_MESSAGES = [
  "ありがとう！",
  "おつかれさま！",
  "たのしかったね",
  "また会おうね",
  "おめでとう！",
  "がんばってね",
  "夢中をありがとう",
  "これからもよろしく",
] as const;

/** リンクの m=（0〜7）を読む。ちがえば undefined */
export function cardIndex(v: unknown): number | undefined {
  if (typeof v !== "string" || !/^[0-7]$/.test(v)) return undefined;
  return Number(v);
}
