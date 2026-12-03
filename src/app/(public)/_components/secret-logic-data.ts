/*
 * 白紙ロジックの問題 30 まい（secret-logic.tsx で使う）。v0.45.0
 * 1 行が 1 まい：[id, 名前（「|」は 一覧で 折り返してよい所）, 地の色, 絵]。絵は 1 文字 1 マスで、「/」で区切る（5 × 5 が 8 まい・8 × 8 が 10 まい・10 × 10 が 12 まい）。
 * - 「.」と「_」は ぬらないマス（.＝地の うすい色・_＝白）。ほかの文字は ぬるマスで、文字が とけたあとの色（PAL）。
 *   ぬるマスと、色のついたマスは いつも同じ（地の色は BG のうすい 1 色と白だけ）。数字のヒントも ここから作るので、絵を直せば ヒントも変わる
 * - どれも、1 行・1 列だけを見て 決めていけば、さいごまで とける（あてずっぽうは いらない。答えは 1 つだけ）。
 *   .work/agent-logic/check.mjs が、30 まいぜんぶを 解いて確かめる（絵を直したら、もう一度）
 * - はじめに読むのは RAW の文字だけ。マスとヒントは、その絵を ひらいたときに作る（puzzleOf）
 */

export type Size = 5 | 8 | 10;
/** label は 一覧に出す名前（「|」は 折り返してよい所）・no は その大きさの中の番号（1 から） */
export type Meta = { id: string; name: string; label: string; n: Size; no: number };
/** rc・cc は 行・列のヒント、wr・wc は その数の いちばん多い所（ヒントの幅に使う） */
export type Puzzle = Meta & { bg: string; art: string; mask: readonly boolean[]; rc: readonly number[][]; cc: readonly number[][]; wr: number; wc: number };

/** 大きさごとの名前と、はじめて とけたときの コイン */
export const LEVELS: readonly { n: Size; name: string; coin: number }[] = [
  { n: 5, name: "かんたん", coin: 1 },
  { n: 8, name: "ふつう", coin: 2 },
  { n: 10, name: "むずかしい", coin: 3 },
];

/** とけたあとの色（sprites.tsx の色に、こい色を少し足したもの） */
const PAL: Record<string, string> = {
  k: "#1f2547", m: "#8a93ab", r: "#e2453c", o: "#f39a2b", O: "#c76a12", y: "#f7d03a", t: "#c99a52", T: "#8a5a22",
  g: "#5fbe85", G: "#2f8f57", s: "#7fd0f5", S: "#45a5d6", b: "#3b5cc4", p: "#8e7cf0", h: "#ee82b4", _: "#ffffff",
};
/** 地の うすい色（水・桃・レモン・みどり・ふじ・あんず） */
const BG: Record<string, string> = { W: "#dff1fc", M: "#fde6f0", L: "#fdf4cf", D: "#ddf4e5", F: "#e9e4fd", A: "#fdeeda" };

const RAW: readonly (readonly [string, string, string, string])[] = [
  // 5 × 5（かんたん）
  ["heart", "ハート", "M", ".r.r./r_rrr/rrrrr/.rrr./..r.."],
  ["house", "おうち", "W", "..r../.rrr./rrrrr/t_tTt/tttTt"],
  ["present", "プレゼント", "F", ".r.r./..r../yyryy/yyryy/yyryy"],
  ["kinoko", "きのこ", "D", ".rrr./r_rrr/rrr_r/.ttt./.ttt."],
  ["tulip", "チュー|リップ", "L", "r.r.r/rrrrr/.rrr./g.G.g/.gGg."],
  ["yacht", "ヨット", "W", "..r../..rr./..rrr/TTTTT/STTTS"],
  ["note", "音符", "L", ".pppp/.p..p/.p..p/pp.pp/pp.pp"],
  ["star", "ほし", "F", "..y../yyyyy/.yyy./.y.y./y...y"],
  // 8 × 8（ふつう）
  ["apple", "りんご", "L", ".....gg./...Tgg../.rrTrrr./rrrrrrrr/r_rrrrrr/rrrrrrrr/.rrrrrr./..rrrr.."],
  ["chick", "ひよこ", "D", "..yyyy../.yyyyyy./.ykyyky./.yyooyy./oyyyyyyo/oyyyyyyo/.yyyyyy./..O..O.."],
  ["crown", "王冠", "F", "...rr.../b..yy..g/y.yyyy.y/yyyyyyyy/yyyyyyyy/yrybbygy/yyyyyyyy/.OOOOOO."],
  ["neko", "ねこ", "L", "k......k/kk....kk/kkkkkkkk/k.kkkk.k/k.kkkk.k/kkkhhkkk/.kkkkkk./..kkkk.."],
  ["kasa", "かさ", "W", "...k..../.rryyrr./rrryyrrr/r.ryyr.r/...k..../...k..../...k.k../...kkk.."],
  ["bandana", "8\u00a0色の バンダナ", "F", "...rr.../..o__o../.y_yy_y./g_gggg_g/s_ssss_s/.b_bb_b./..p__p../...hh..."],
  ["fish", "さかな", "W", "S......./..ooo.../.oo_oo.o/oko_oooo/ooo_oooo/ooo_oooo/.oo_oo.o/..ooo..."],
  ["mug", "マグカップ", "A", "..m..m../.m..m.../..m..m../rrrrrr../r_rrrrrr/r_rrrr.r/rrrrrrrr/.rrrr..."],
  ["rocket", "ロケット", "F", "...rr.../..rrrr../..b__b../..bSSb../..b__b../.rb__br./rrbbbbrr/r..oo..r"],
  ["kujira", "くじら", "W", ".S.S..../..S..b.b/..S..bbb/.bbb..b./bbbbbbb./bkbbbbb./b__bbbb./.___bb.."],
  // 10 × 10（むずかしい）
  ["cake", "ケーキ", "W", "..y..y..y./..r..b..g./..r..b..g./.hhhhhhhh./hhhhhhhhhh/h_hh__hh_h/tttttttttt/t_tt_tt_tt/tttttttttt/.kkkkkkkk."],
  ["camera", "カメラ", "L", "...pppp.../.r.pppp.../pppppppppp/p_ppkkpppp/pppk__kppp/ppk_ss_kpp/ppk_ss_kpp/pppk__kppp/ppppkkpppp/pppppppppp"],
  ["tree", "ツリー", "W", "....yy..../....GG..../...GGGG.../..GrGGGG../...GGGG.../..GGGGyG../.GbGGGGGG./GGGGrGGGpG/....TT..../...TTTT..."],
  ["trophy", "トロフィー", "F", "..yyyyyy../yyyyyyyyyy/y.y_yyyy.y/y.y_yyyy.y/.yyyyyyyy./...yyyy.../....yy..../....yy..../...OOOO.../..OOOOOO.."],
  ["train", "でんしゃ", "A", "....kk..../...k..k.../.gggggggg./g__g__g__g/g__g__g__g/gggggggggg/yyyyyyyyyy/.gggggggg./.kk....kk./kkkkkkkkkk"],
  ["guitar", "ギター", "L", "...kTTk.../...kTTk.../....TT..../....TT..../..ooTToo../..ookkoo../...okko.../.oooooooo./.ooTTTToo./..oooooo.."],
  ["cho", "ちょうちょ", "D", "...k..k.../pp..kk..pp/p_ppkkpp_p/ppppkkpppp/.pppkkppp./..hhkkhh../.hhhkkhhh./.h_hkkh_h./.hhh..hhh./..h....h.."],
  ["game", "ゲーム機", "F", ".GG....GG./gggggggggg/gg_ggggrgg/g___ggyggb/gg_ggggogg/gggggggggg/gggggggggg/ggg....ggg/gg......gg/g........g"],
  ["kikyu", "気球", "W", "...ryyr.../..r_yy_r../.r_ryyr_r./rr_ryyr_rr/rr_ryyr_rr/.r_ryyr_r./..r_yy_r../...k..k.../....TT..../....TT...."],
  ["penguin", "ペンギン", "W", "...kkkk.../..kkkkkk../..k_kk_k../..k_oo_k../.kkk__kkk./kkk____kkk/k.k____k.k/..k____k../..kkkkkk../..oo..oo.."],
  ["usagi", "うさぎ", "D", "..mm..mm../.mh_mm_hm./.mh_mm_hm./.mh_mm_hm./.m______m./m__k__k__m/m__k__k__m/mhh_kk_hhm/.m______m./..mmmmmm.."],
  ["shiro", "しろ", "W", "..kkkkkkkk/..k______k/royygsbbph/rrk______k/..k_k__k_k/..k_k__k_k/..kh_kk_hk/..k______k/..kkkkkkkk/...k....k."],
];

const sizeOf = (art: string) => art.indexOf("/") as Size;
const noOf = new Map<Size, number>();
export const PUZZLES: readonly Meta[] = RAW.map(([id, name, , art]) => {
  const n = sizeOf(art);
  noOf.set(n, (noOf.get(n) ?? 0) + 1);
  return { id, name: name.replace("|", ""), label: name, n, no: noOf.get(n) ?? 0 };
});
export const metaOf = (id: string) => PUZZLES.find((p) => p.id === id);
export const levelOf = (n: Size) => LEVELS.find((l) => l.n === n) ?? LEVELS[0];

/** つづいている所の長さ（ヒントの数字。1 つも なければ空） */
export function runsOf(on: readonly boolean[]): number[] {
  const out: number[] = [];
  let n = 0;
  for (const b of on) {
    if (b) n++;
    else if (n) {
      out.push(n);
      n = 0;
    }
  }
  if (n) out.push(n);
  return out;
}
export const rowOf = <T>(a: readonly T[], n: number, y: number) => a.slice(y * n, y * n + n);
export const colOf = <T>(a: readonly T[], n: number, x: number) => a.filter((_, i) => i % n === x);

const made = new Map<string, Puzzle>();
/** その問題の マスとヒント（ひらいたときに作って、とっておく） */
export function puzzleOf(id: string): Puzzle {
  const hit = made.get(id);
  if (hit) return hit;
  const i = Math.max(0, RAW.findIndex((r) => r[0] === id));
  const [, , bg, rows] = RAW[i];
  const n = sizeOf(rows);
  const art = rows.split("/").join("");
  const mask = [...art].map((c) => c !== "." && c !== "_");
  const lines = Array.from({ length: n }, (_, k) => k);
  const rc = lines.map((y) => runsOf(rowOf(mask, n, y)));
  const cc = lines.map((x) => runsOf(colOf(mask, n, x)));
  const most = (a: readonly number[][]) => Math.max(1, ...a.map((c) => c.length));
  const p: Puzzle = { ...PUZZLES[i], bg: BG[bg], art, mask, rc, cc, wr: most(rc), wc: most(cc) };
  made.set(id, p);
  return p;
}
/** とけたあとの、そのマスの色 */
export const colorAt = (p: Puzzle, i: number) => PAL[p.art[i]] ?? p.bg;

/** 横に続くマスを 1 つの四角にした、色ごとの線（key が "" のマスは描かない） */
export function pathsOf(n: number, keyAt: (i: number) => string): { fill: string; d: string }[] {
  const by = new Map<string, string>();
  for (let y = 0; y < n; y++)
    for (let x = 0, w = 1; x < n; x += w, w = 1) {
      const c = keyAt(y * n + x);
      while (x + w < n && keyAt(y * n + x + w) === c) w++;
      if (c) by.set(c, `${by.get(c) ?? ""}M${x} ${y}h${w}v1h-${w}z`);
    }
  return [...by].map(([fill, d]) => ({ fill, d }));
}

/** きょうの 1 まい（8 × 8 と 10 × 10 の 22 まいから、日づけで決まる。22 日で ひとまわりして、つづけて同じ絵には ならない） */
const POOL = PUZZLES.filter((p) => p.n > 5);
export function dailyOf(day: string): string {
  const t = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  if (!Number.isFinite(t)) return POOL[0].id;
  const k = POOL.length;
  return POOL[(((t * 7 + 3) % k) + k) % k].id;
}
