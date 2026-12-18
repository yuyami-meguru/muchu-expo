/*
 * 開いたときの演出の一覧（名前・ひとこと・色）。サーバー（page.tsx：はじめに出す演出を選ぶ）と画面の両方から読む。
 * 絵を描く中身は opening/<id>.ts（load.ts が、使うときに読みこむ）。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」→ 白いバンダナの 8 色に 1 つずつ、8 つの演出。
 * 9 つ目（ありがとう）は、ひみつのノートを全部うめた人だけが見られる（secret-found.ts）
 */

export const PATTERN_IDS = ["nijimi", "sumi", "shibori", "fubuki", "dot", "gosen", "page", "shabon", "arigato", "yuki", "hanabi", "hikouki", "parapara", "fusen", "kusha", "shoji", "kakizome", "kazaguruma", "makimono", "orizuru", "ehon", "mangekyo", "domino", "scratch", "jigsaw", "aburidashi", "kagee", "kamishibai", "glass", "sunae", "shishimai", "karakuri", "hinode", "tree", "chochin", "hitsuji", "hatsuyume", "popcorn", "shishu"] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

export type PatternMeta = {
  id: PatternId;
  name: string;
  /** カードのひとこと */
  hint: string;
  /** カードの色（バンダナの 8 色のどれか） */
  color: string;
  /** ひみつの演出（ノートを全部うめるまで出さない。ふつうの「おまかせ」「はじめに出す演出」にも入れない） */
  secret?: boolean;
  /**
   * おまけの演出（v0.39.0。2026-12-01 ユーザー「9 周目も足す」）。バンダナの 8 色に 1 つずつの「8 つ」には数えない
   * （［8 つつづけて見る］・ひみつ「8 つの白紙」には入らない）。「おまかせ」と、開いたときの演出には入る
   */
  extra?: boolean;
};

export const PATTERNS: readonly PatternMeta[] = [
  { id: "nijimi", name: "にじみ", hint: "絵の具のしずくが、紙にじわじわにじむ", color: "#7fd0f5" },
  { id: "sumi", name: "すみながし", hint: "水にうかべた色が、輪になって流れる", color: "#8e7cf0" },
  { id: "shibori", name: "しぼり染め", hint: "白い布が、うずまきの色に染まる", color: "#e2453c" },
  { id: "fubuki", name: "紙ふぶき", hint: "白紙がやぶれて、色とりどりに舞う", color: "#f7d03a" },
  { id: "dot", name: "ドット", hint: "白いマスが、1 つずつ色に変わる", color: "#5fbe85" },
  { id: "gosen", name: "五線譜", hint: "白紙に音符がならんで、色が鳴る", color: "#3b5cc4" },
  { id: "page", name: "ページ", hint: "白紙のページを、めくってみる", color: "#f39a2b" },
  { id: "shabon", name: "しゃぼん玉", hint: "しゃぼん玉が、白紙をはじいて消える", color: "#ee82b4" },
  { id: "arigato", name: "ありがとう", hint: "ひみつを全部見つけた人だけの演出", color: "#1f2547", secret: true },
  { id: "yuki", name: "ゆき", hint: "白紙に雪がふって、とけると色が出てくる", color: "#7fd0f5", extra: true },
  { id: "hanabi", name: "はなび", hint: "白紙の夜空に、8 色の花火がひらく", color: "#e2453c", extra: true },
  // v0.40.0（2026-12-01 ユーザー「10 周目も足す」）
  { id: "hikouki", name: "かみひこうき", hint: "白紙を折って、ひこうきに。すーっと飛んでいく", color: "#3b5cc4", extra: true },
  { id: "parapara", name: "ぱらぱらまんが", hint: "白紙のノートがめくれて、しろが走りだす", color: "#f39a2b", extra: true },
  // v0.41.0（2026-12-01 ユーザー「11 周目も足す」）
  { id: "fusen", name: "ふうせん", hint: "8 色のふうせんが、白紙をもち上げて飛んでいく", color: "#ee82b4", extra: true },
  { id: "kusha", name: "くしゃくしゃ", hint: "白紙がくしゃっと丸まって、ころがっていく", color: "#5fbe85", extra: true },
  // v0.42.0（2026-12-02 ユーザー「12 周目も足す」）
  { id: "shoji", name: "しょうじ", hint: "白紙のしょうじに穴があいて、すーっとひらく", color: "#f7d03a", extra: true },
  { id: "kakizome", name: "かきぞめ", hint: "白紙に、筆で大きく「夢」。8 色になって飛んでいく", color: "#8e7cf0", extra: true },
  // v0.43.0（2026-12-02 ユーザー「13 周目も足す」）。ひとことは作り終えてから見直す
  { id: "kazaguruma", name: "かざぐるま", hint: "白紙を切って、8\u00a0色のかざぐるま。しろをつれて飛んでいく", color: "#f39a2b", extra: true },
  { id: "makimono", name: "まきもの", hint: "白紙に、8\u00a0色の山の絵。くるくる巻いて、ころがっていく", color: "#3b5cc4", extra: true },
  // v0.44.0（2026-12-03 ユーザー「14 周目も足す」）。ひとことは作り終えてから見直す
  { id: "orizuru", name: "おりづる", hint: "白紙を折って、つるに。しろと飛んでいく", color: "#ee82b4", extra: true },
  { id: "ehon", name: "とびだすえほん", hint: "白紙のえほんから、8\u00a0色の町が とびだす", color: "#5fbe85", extra: true },
  // v0.45.0（2026-12-03 ユーザー「15 周目も足す」）
  { id: "mangekyo", name: "まんげきょう", hint: "白紙のかけらが、8\u00a0色の花に。しろも、8\u00a0人に", color: "#8e7cf0", extra: true },
  { id: "domino", name: "ドミノ", hint: "白い札がパタパタ。8\u00a0色の「夢中」になる", color: "#e2453c", extra: true },
  // v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
  { id: "scratch", name: "スクラッチ", hint: "けずると、白紙の 下から 8\u00a0色の にじ", color: "#3b5cc4", extra: true },
  // v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
  { id: "aburidashi", name: "あぶりだし", hint: "あたためると、白紙に うかぶ 絵", color: "#c76a12", extra: true },
  { id: "kagee", name: "かげえ", hint: "白紙の しょうじに、しろの かげえ", color: "#3b3f4f", extra: true },
  { id: "jigsaw", name: "ジグソー", hint: "白紙が 8\u00a0色の パズルに。しろが カチッ", color: "#f39a2b", extra: true },
  // v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）。ひとことは作り終えてから見直す
  { id: "kamishibai", name: "かみしばい", hint: "白紙の かみしばい。ぬくと、おはなしが はじまる", color: "#c99a52", extra: true },
  { id: "glass", name: "ステンドグラス", hint: "白紙の 線に 光が さして、8\u00a0色の まどに", color: "#3b5cc4", extra: true },
  // v0.49.0（2026-12-08 ユーザー「19 周目も足す」）。すなえの ひとことは、作り終えてから見直した
  { id: "sunae", name: "すなえ", hint: "のりで かいた 花に、8\u00a0色の すなが さらさら", color: "#c99a52", extra: true },
  { id: "shishimai", name: "ししまい", hint: "ししまいが おどって、白紙を ぱくっ。いい 年に なりますように", color: "#e2453c", extra: true },
  // v0.50.0（2026-12-10 ユーザー「20 周目も足す」）。からくりどけいの ひとことは、作り終えてから見直した
  { id: "karakuri", name: "からくりどけい", hint: "白紙が とけいの 塔に。12\u00a0時、白い にんぎょうが ドレミで 8\u00a0色に", color: "#8a5a22", extra: true },
  { id: "hinode", name: "ひので", hint: "白紙の 空に、ひのでが のぼる。8\u00a0色の ひかり", color: "#f39a2b", extra: true },
  // v0.51.0（2026-12-14 ユーザー「21 周目も足す」）。ひとことは、作り終えてから見直した
  { id: "tree", name: "ツリー", hint: "白紙が おれて ツリーに。8\u00a0色の かざりと ほし。しろが ばあ！", color: "#2f8f57", extra: true },
  { id: "chochin", name: "ちょうちん", hint: "白い ちょうちんに 8\u00a0色の あかり。空へ のぼって 白紙に もどる", color: "#e2453c", extra: true },
  // v0.52.0（2026-12-15 ユーザー「22 周目も足す」）。ひとことは作り終えてから見直す
  { id: "hitsuji", name: "ひつじ", hint: "白紙が もこもこの ひつじに。8\u00a0色の さくを とびこえて、雲に なる", color: "#f7d03a", extra: true },
  { id: "hatsuyume", name: "はつゆめ", hint: "白紙が ひらいて はつゆめ。ふじさん・たか・なすびと 8\u00a0色の にじ", color: "#3b5cc4", extra: true },
  // v0.53.0（2026-12-18 ユーザー「23 周目も足す」）。ひとことは作り終えてから見直す
  { id: "popcorn", name: "ポップコーン", hint: "白紙の つぶが ポン！ 8\u00a0色の ポップコーンを しろが ぱくり", color: "#f39a2b", extra: true },
  { id: "shishu", name: "ししゅう", hint: "白い バンダナに 8\u00a0色の 糸で 花の ししゅう。さいごは するっと 白紙に", color: "#e2453c", extra: true },
];

/** ふつうに選べる 8 つ（バンダナの 8 色に 1 つずつ。ひみつの演出・おまけの演出を除く） */
export const PUBLIC_PATTERNS = PATTERNS.filter((p) => !p.secret && !p.extra);
/** おまけの演出（v0.39.0） */
export const EXTRA_PATTERNS = PATTERNS.filter((p) => p.extra);
/** おまかせ・開いたときの演出で選ぶもの（8 つ＋おまけ。ひみつの演出は除く） */
export const ROTATION = PATTERNS.filter((p) => !p.secret);
export const isPatternId = (v: unknown): v is PatternId => typeof v === "string" && (PATTERN_IDS as readonly string[]).includes(v);
export const patternOf = (id: PatternId) => PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];

/** はじめて開いた人に出す演出（いちばんはじめに作った、絵の具のにじみ） */
export const FIRST_PATTERN: PatternId = "nijimi";

/**
 * おまかせで 1 つ選ぶ（前と同じものは選ばない）。r は 0〜1 の乱数
 */
export function pickPattern(last: string | undefined, r: number, pool: readonly PatternMeta[] = ROTATION): PatternId {
  const list = pool.filter((p) => p.id !== last);
  const from = list.length ? list : pool;
  return from[Math.min(from.length - 1, Math.floor(r * from.length))].id;
}
