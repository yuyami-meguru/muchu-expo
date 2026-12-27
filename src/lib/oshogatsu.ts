/*
 * v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）：お正月モードの 日づけの 計算。
 * サーバー（page.tsx・枠の layout.tsx・ゲームの ページ）と 画面（_components/oshogatsu-*.tsx）の 両方で 使う（日づけの 文字だけを 見る。時計は 見ない）。
 *
 *   したく（12/27〜30）→ 大みそか（12/31）→ お正月（1/1〜7）→（ふだん 1/8〜10）→ 鏡びらき（1/11）
 *
 * 毎年 くりかえす。松の内（お正月の かざりを 出して おく あいだ）と 鏡びらきの 日は、ところに よって ちがう（松の内は 1/7 まで・1/15 まで、
 * 鏡びらきは 1/11・1/15 など）。このサイトでは 1/7 と 1/11 に して、画面には「ちがう 日の ところも あるよ」と 書く
 */

/** none＝ふだん */
export type NyPhase = "none" | "shitaku" | "misoka" | "shogatsu" | "kagami";

const split = (day: string) => day.split("-").map(Number) as [number, number, number];

/** その日（YYYY-MM-DD）の お正月モード */
export function nyPhaseOf(day: string): NyPhase {
  const [, m, d] = split(day);
  if (m === 12) return d === 31 ? "misoka" : d >= 27 ? "shitaku" : "none";
  if (m === 1) return d <= 7 ? "shogatsu" : d === 11 ? "kagami" : "none";
  return "none";
}

/** むかえる年・むかえた年（12 月は 来年、ほかは その年） */
export function nyYearOf(day: string): number {
  const [y, m] = split(day);
  return m === 12 ? y + 1 : y;
}

/** お正月（1/1）まで あと 何日（12 月の 日づけで） */
export const daysToNy = (day: string) => 32 - split(day)[2];

/** えと（十二支）。2020 年が ねずみ */
const ETO = ["ねずみ", "うし", "とら", "うさぎ", "たつ", "へび", "うま", "ひつじ", "さる", "とり", "いぬ", "いのしし"] as const;
export const etoOf = (y: number): (typeof ETO)[number] => ETO[(((y - 2020) % 12) + 12) % 12];

/** 元日から 七日までの 日の 名前 */
export const NY_DAYS = ["元日", "二日", "三日", "四日", "五日", "六日", "七日"] as const;
const DOW = ["日", "月", "火", "水", "木", "金", "土"] as const;
/** その日の 曜日 */
export function dowOf(day: string) {
  const [y, m, d] = split(day);
  return DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/* ───── 見本（/?oshogatsu=…）───── */

/**
 * その日に ならないと 見られない 画面を、前もって 見る（本番でも 使える。どこからも リンクは していない）。
 * 見本の おとしだまと かざりつけは、記録に のこさない（oshogatsu-store.ts）。時計は 下の 時刻から うごきだす（count は 20 秒で 年が あける）
 */
export type NyPreviewId = "shitaku" | "misoka" | "count" | "ganjitsu" | "futsuka" | "nanakusa" | "kagami";
type Preview = { id: NyPreviewId; name: string; m: number; d: number; h: number; mi: number; s: number };
export const NY_PREVIEWS: readonly Preview[] = [
  { id: "shitaku", name: "したく", m: 12, d: 28, h: 10, mi: 0, s: 0 },
  { id: "misoka", name: "大みそか", m: 12, d: 31, h: 20, mi: 0, s: 0 },
  { id: "count", name: "年が あける", m: 12, d: 31, h: 23, mi: 59, s: 40 },
  { id: "ganjitsu", name: "元日", m: 1, d: 1, h: 7, mi: 30, s: 0 },
  { id: "futsuka", name: "二日", m: 1, d: 2, h: 11, mi: 0, s: 0 },
  { id: "nanakusa", name: "七日", m: 1, d: 7, h: 17, mi: 0, s: 0 },
  { id: "kagami", name: "鏡びらき", m: 1, d: 11, h: 11, mi: 0, s: 0 },
];
const two = (n: number) => String(n).padStart(2, "0");

/** 見本の 日と 時刻（today：ほんとうの きょう。いちばん 近い お正月を 見せる）。知らない 名前なら null */
export function nyPreviewOf(q: unknown, today: string): { id: NyPreviewId; day: string; time: string } | null {
  const p = NY_PREVIEWS.find((x) => x.id === q);
  if (!p) return null;
  const [y, m] = split(today);
  const year = m === 1 ? y : y + 1;
  return { id: p.id, day: `${p.m === 12 ? year - 1 : year}-${two(p.m)}-${two(p.d)}`, time: `${two(p.h)}:${two(p.mi)}:${two(p.s)}` };
}

/* ───── クッキー ───── */

/** かざりを しまった 人（喪中の 人・ふだんの 表紙が いい 人）。サーバーが はじめから ふだんの 表紙を 描けるように、クッキーに おく */
export const NY_OFF_COOKIE = "hs-ny-off";
/** お正月に はじめて 開いた ときの 演出を、もう 見た 年（1 年に 1 回だけ、［もう 見た］の しるしが あっても 出す） */
export const NY_SEEN_COOKIE = "hs-ny";
/** お正月に 開いた ときの 演出（日ごと。前と おなじに なる ときは、ほかの 日の もの） */
export const NY_OPENINGS = ["hinode", "hatsuyume", "shishimai", "hitsuji", "kakizome", "shishimai", "hitsuji"] as const;
export function nyOpeningOf(day: string, last?: string): (typeof NY_OPENINGS)[number] {
  const i = Math.min(6, Math.max(0, split(day)[2] - 1));
  return NY_OPENINGS[i] !== last || i === 0 ? NY_OPENINGS[i] : NY_OPENINGS[(i + 1) % 7];
}

/** きょうの したく・きょうの あそび（MM-DD → 章）。12/28 からの「きょうの おねがい」の 1 つめも、これと おなじ 遊び（secret-store.ts の NY_FIRST） */
export const NY_TODAY: Readonly<Record<string, { id: string; why: readonly string[] }>> = {
  "12-27": { id: "hs-ok", why: ["お正月の まえに、", "へやを ぴかぴかに。"] },
  "12-28": { id: "hs-mo", why: ["かがみもちの おもちを、", "ぺったん ぺったん。"] },
  "12-29": { id: "hs-ng", why: ["ねんがじょうを つくって、", "だれかに おくろう。"] },
  "12-30": { id: "hs-os", why: ["おせちを、じゅうばこに", "きれいに つめよう。"] },
  "12-31": { id: "hs-jk", why: ["ことしの もやもやを、", "色に かえよう。"] },
  "01-01": { id: "hs-hm", why: ["しろと いっしょに、", "とりいを くぐろう。"] },
  "01-02": { id: "hs-kg", why: ["ことしの ことばを、", "ふでで かいて みよう。"] },
  "01-03": { id: "hs-hn", why: ["まけると、ほっぺに", "色の まる！"] },
  "01-04": { id: "hs-kt", why: ["しろより はやく、", "とれるかな？"] },
  "01-05": { id: "hs-tk", why: ["白い たこを ぬって、", "お正月の 空へ。"] },
  "01-06": { id: "hs-fk", why: ["目かくしで、しろの かお。", "わらう かどには ふくが 来る。"] },
  "01-07": { id: "hs-gm", why: ["まわすと、色が", "まざって 見えるよ。"] },
};
/** お正月の あそび（ゲームの ページの 上・お正月の 札に ならべる 順） */
export const NY_GAMES = ["hs-hm", "hs-mk", "hs-hn", "hs-tk", "hs-gm", "hs-kt", "hs-sg", "hs-fk", "hs-kg", "hs-do", "hs-mo", "hs-os", "hs-ng", "hs-jk"] as const;
