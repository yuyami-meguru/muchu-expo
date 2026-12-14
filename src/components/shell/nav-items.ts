import type { IconName } from "@/components/icons";

/* メニューの項目（AVERIX の nav-items と同じ形）。枠（shell）は項目を受け取って並べるだけ。 */

export type NavItem = {
  /** active と比べる名前 */
  key: string;
  label: string;
  /** スマホの下のメニューに出す短い名前（なければ label） */
  short?: string;
  href: string;
  icon: IconName;
  /** 赤い丸の数（左メニュー） */
  count?: number;
  /** 下のメニューで、数の代わりに出す赤い点 */
  dot?: boolean;
  /** 新しいタブで開く（お店の人の「お客さんの画面」など。いまの画面を閉じないように） */
  newTab?: boolean;
};

export type NavGroup = { label?: string; items: NavItem[] };

export type FooterColumn = { title: string; links: { label: string; href: string }[] };

/* ───── お客さん側（だれでも見られる） ───── */
export const PUBLIC_NAV: NavItem[] = [
  { key: "home", label: "ホーム", href: "/", icon: "ホーム" },
  { key: "shops", label: "お店・出し物", short: "お店", href: "/shops", icon: "一覧" },
  { key: "schedule", label: "タイムテーブル", short: "予定", href: "/schedule", icon: "時間" },
  { key: "map", label: "マップ", href: "/map", icon: "地図" },
  // パソコンの上のメニューはページの名前（ご来場の方へ）、スマホの下のタブは短く（ご案内）
  { key: "info", label: "ご来場の方へ", short: "ご案内", href: "/info", icon: "情報" },
];

/**
 * v0.52.0（2026-12-15 ユーザー「新しく真ん中の予定をゲームに変更して見やすさを上げよっか」）：
 * ひみつのホームの ころ（11/29 から）は、下の タブの まんなか（予定）を「ゲーム」に（遊びの 一覧＝(public)/games）。
 * タイムテーブルは、いちばん下の 案内から 開ける
 */
const GAMES_ITEM: NavItem = { key: "games", label: "ゲーム", href: "/games", icon: "ゲーム" };
export function publicNav(secret: boolean): NavItem[] {
  return secret ? PUBLIC_NAV.map((i) => (i.key === "schedule" ? GAMES_ITEM : i)) : PUBLIC_NAV;
}

export const PUBLIC_FOOTER: FooterColumn[] = [
  {
    title: "見る",
    links: [
      { label: "お店・出し物", href: "/shops" },
      { label: "タイムテーブル", href: "/schedule" },
      { label: "校内ラジオ", href: "/radio" },
      { label: "夢中アワード", href: "/award" },
      { label: "マップ", href: "/map" },
      { label: "ご来場の方へ・アクセス", href: "/info" },
      { label: "アンケート", href: "/survey" },
    ],
  },
  {
    title: "お店・実行委員の方へ",
    links: [{ label: "お店・実行委員の入口", href: "/staff" }],
  },
];

/** いちばん下の案内。校内ラジオを隠しているとき（radio-shop.ts）は「校内ラジオ」を外す。ひみつのホームの ころは、「見る」の はじめに「ゲーム」 */
export function publicFooter(radio: boolean, secret = false): FooterColumn[] {
  const cols = radio ? PUBLIC_FOOTER : PUBLIC_FOOTER.map((c) => ({ ...c, links: c.links.filter((l) => l.href !== "/radio") }));
  return secret ? cols.map((c, i) => (i === 0 ? { ...c, links: [{ label: "ゲーム", href: "/games" }, ...c.links] } : c)) : cols;
}

/* ───── 従業員側（お店の人・実行委員） ───── */
/** 実行委員・先生（合言葉でログイン） */
export const ADMIN_GROUPS: NavGroup[] = [
  {
    label: "当日",
    items: [
      { key: "home", label: "いまの様子", href: "/staff", icon: "ホーム" },
      { key: "news", label: "全体のお知らせ", short: "お知らせ", href: "/staff/news", icon: "お知らせ" },
      { key: "tools", label: "当日の道具", href: "/staff/tools", icon: "設定" },
      { key: "radio", label: "校内ラジオ", short: "ラジオ", href: "/staff/radio", icon: "マイク" },
      { key: "survey", label: "アンケートの集計", href: "/staff/survey", icon: "成績" },
      { key: "award", label: "夢中アワード", href: "/staff/award", icon: "星" },
      // お客さんが見ている画面をすぐ確かめられるように（新しいタブで。いまの画面は閉じない）
      { key: "site", label: "お客さんの画面", href: "/", icon: "外へ", newTab: true },
    ],
  },
  {
    label: "準備",
    items: [
      { key: "shops", label: "お店の情報", href: "/staff/shops", icon: "一覧" },
      { key: "depts", label: "部門", href: "/staff/depts", icon: "しぼる" },
      { key: "places", label: "地図のピン", href: "/staff/places", icon: "地図" },
      { key: "qr", label: "お店の人に配る QR", href: "/staff/qr", icon: "鍵" },
      { key: "posters", label: "会場に貼るポスター", href: "/staff/posters", icon: "QR" },
      { key: "log", label: "変更の記録", href: "/staff/log", icon: "直す" },
    ],
  },
  {
    label: "ヘルプ",
    items: [{ key: "help", label: "使い方", href: "/staff/help", icon: "質問" }],
  },
];

/** スマホの下のメニュー（当日よく使う順）。地図のピンなど準備の画面は「その他」から */
export const ADMIN_TABS: NavItem[] = [
  { key: "home", label: "いまの様子", href: "/staff", icon: "ホーム" },
  { key: "shops", label: "お店の情報", short: "お店", href: "/staff/shops", icon: "一覧" },
  { key: "news", label: "全体のお知らせ", short: "お知らせ", href: "/staff/news", icon: "お知らせ" },
  { key: "radio", label: "校内ラジオ", short: "ラジオ", href: "/staff/radio", icon: "マイク" },
  { key: "more", label: "その他", href: "/staff/more", icon: "その他" },
];

/** お店の人（お店の QR でログイン）。自分のお店だけ。開催前は紹介を書く画面でもあるので、「売り切れ」でなく「お店の画面」と呼ぶ */
export function shopTabs(shopId: string): NavItem[] {
  return [
    { key: "home", label: "お店の画面", short: "お店", href: "/staff", icon: "値札" },
    { key: "view", label: "お客さんの画面", href: `/shops/${shopId}`, icon: "外へ", newTab: true },
    { key: "help", label: "使い方", href: "/staff/help", icon: "質問" },
  ];
}
