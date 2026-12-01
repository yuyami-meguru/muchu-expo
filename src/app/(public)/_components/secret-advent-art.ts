/*
 * 12 月のまど（v0.38.0）のドット絵。1 文字 = 1 マス、「.」は透明、色の文字は sprites.tsx の PAL と同じ
 * （k 紺の線・w 白・l 明るい灰・y 黄・o オレンジ・r 赤・g 緑・G こい緑・b 青・t 木・T こい木 など）。
 * 描くのは sprites.tsx の Pixels（同じ描き方・同じ色）
 */

type Rows = readonly string[];

/** プレゼント（赤い箱に黄色のリボン） */
export const PRESENT: Rows = [
  "..kkk....kkk..",
  ".kyyyk..kyyyk.",
  ".kyyykkkkyyyk.",
  "..kkkkyykkkk..",
  "kkkkkkyykkkkkk",
  "krrrrryyrrrrrk",
  "krrrrryyrrrrrk",
  "kyyyyyyyyyyyyk",
  "krrrrryyrrrrrk",
  "krrrrryyrrrrrk",
  "krrrrryyrrrrrk",
  "kkkkkkkkkkkkkk",
];

/** ほし */
export const STAR: Rows = [
  "......k......",
  ".....kyk.....",
  ".....kyk.....",
  "kkkkkyyykkkkk",
  ".kyyyywyyyyk.",
  "..kyyyyyyyk..",
  "...kyyyyyk...",
  "..kyyykyyyk..",
  "..kyyk.kyyk..",
  ".kyyk...kyyk.",
  ".kkk.....kkk.",
];

/** すず（赤いリボンつき） */
export const BELL: Rows = [
  "..kk....kk..",
  ".krrk..krrk.",
  "..kkrkkrkk..",
  "....kyyk....",
  "...kyywyk...",
  "..kyywyyyk..",
  "..kyywyyyk..",
  "..kyyyyyyk..",
  ".kyyyyyyyyk.",
  "kyyyyyyyyyyk",
  "kkkkkkkkkkkk",
  "....kOOk....",
  ".....kk.....",
];

/** ゆきの けっしょう */
export const SNOWFLAKE: Rows = [
  "......b......",
  "....b.b.b....",
  ".b...bbb...b.",
  "..b...b...b..",
  "...b..b..b...",
  "b...b.b.b...b",
  "bbbbbbsbbbbbb",
  "b...b.b.b...b",
  "...b..b..b...",
  "..b...b...b..",
  ".b...bbb...b.",
  "....b.b.b....",
  "......b......",
];

/** てぶくろ */
export const MITTEN: Rows = [
  "....kkkk..",
  "...krrrrk.",
  "...krrrrrk",
  ".kkkrrrrrk",
  "krrkrrrrrk",
  "krrrrrrrrk",
  ".krrrrrrrk",
  "..krrrrrrk",
  "..kwwwwwwk",
  "..kwlwlwlk",
  "..kkkkkkkk",
];

/** ココア（湯気つき） */
export const MUG: Rows = [
  "..l...l...l..",
  "...l...l...l.",
  "..l...l...l..",
  "kkkkkkkkkkk..",
  "kTTTTTTTTTkk.",
  "krrrrrrrrrk.k",
  "krrwrrrrrrk.k",
  "krrwrrrrrrkk.",
  "krrrrrrrrrk..",
  ".krrrrrrrk...",
  "..kkkkkkk....",
];

/** ゆきだるま */
export const SNOWMAN: Rows = [
  "....kkkk....",
  "....kddk....",
  "...kkkkkk...",
  "...kwwwwk...",
  "..kwkwwkwk..",
  "..kwwwoowk..",
  "...kwwwwk...",
  "..krrrrrrk..",
  ".kwwwwwrrwk.",
  "kwwwwkwwrwwk",
  "kwwwwwwwwwwk",
  "kwwwwkwwwwwk",
  "kwwwwwwwwwwk",
  ".kwwwwwwwwk.",
  "..kkkkkkkk..",
];

/** ろうそく */
export const CANDLE: Rows = [
  "....o....",
  "...oyo...",
  "...oyo...",
  "....y....",
  "....k....",
  "..kkkkk..",
  "..kwrrk..",
  "..kwrrk..",
  "..krrrk..",
  "..krrrk..",
  "..krrrk..",
  "kkkkkkkkk",
  "kyyyyyyyk",
  ".kkkkkkk.",
];

/** くつした */
export const SOCK: Rows = [
  "..kkkkkk...",
  "..kwwwwk...",
  "..kwlwlk...",
  "..kkkkkk...",
  "..krrrrk...",
  "..kggggk...",
  "..krrrrk...",
  "..krrrrrk..",
  ".krrrrrrrk.",
  "krrrrrrrrrk",
  "krrrrrrrrrk",
  ".kkkkkkkkk.",
];

/** クッキー（チョコチップ） */
export const COOKIE: Rows = [
  "...kkkkkk...",
  "..kttttttk..",
  ".kttTtttttk.",
  "kttttttTtttk",
  "ktTtttttttTk",
  "kttttTtttttk",
  "ktttttttTttk",
  "kttTtttttttk",
  ".ktttttTttk.",
  "..kttttttk..",
  "...kkkkkk...",
];

/** ツリーのかざり玉 */
export const ORNAMENT: Rows = [
  "....kkk....",
  "....kyk....",
  "...kkkkk...",
  "..kbbbbbk..",
  ".kbbwbbbbk.",
  "kbbwbbbbbbk",
  "kbbbbbbbbbk",
  "kyyyyyyyyyk",
  "kbbbbbbbbbk",
  ".kbbbbbbbk.",
  "..kbbbbbk..",
  "...kkkkk...",
];

/*
 * 大きなツリー（開けたまどの数だけ、かざりが光る）。幅 31・高さ 37 マス。
 * 上から 3 段の三角と、みき。右がわを少しこい緑にして、立体に見せる
 */
export const TREE_W = 31;
export const TREE_H = 37;
/** 段ごとの [はじめの行, おわりの行, はじめの半分の幅, おわりの半分の幅] */
const TIERS: [number, number, number, number][] = [
  [4, 12, 1, 7],
  [10, 21, 3, 11],
  [18, 32, 5, 15],
];
const TRUNK = { y0: 33, y1: 36, hw: 2 };

function half(y: number) {
  let hw = -1;
  for (const [a, b, h0, h1] of TIERS) if (y >= a && y <= b) hw = Math.max(hw, Math.round(h0 + ((h1 - h0) * (y - a)) / (b - a)));
  return hw;
}

function treeRows(): Rows {
  const c = (TREE_W - 1) / 2;
  const rows: string[] = [];
  for (let y = 0; y < TREE_H; y++) {
    let line = "";
    for (let x = 0; x < TREE_W; x++) {
      const dx = x - c;
      if (y >= TRUNK.y0) {
        const ad = Math.abs(dx);
        line += ad < TRUNK.hw ? "T" : ad === TRUNK.hw ? "k" : y === TRUNK.y1 && ad <= TRUNK.hw + 2 ? "k" : ".";
        continue;
      }
      const hw = half(y);
      if (hw < 0 || Math.abs(dx) > hw) {
        line += ".";
        continue;
      }
      // ふち（左右のはしと、段のいちばん下の行）
      const edge = Math.abs(dx) === hw || half(y + 1) < Math.abs(dx);
      line += edge ? "k" : dx > hw * 0.45 ? "G" : "g";
    }
    rows.push(line);
  }
  return rows;
}
export const TREE: Rows = treeRows();

/** かざりの場所（ツリーのマス目の [x, y]）。25 こ。上から、段ごとに左から */
export const ORN_SPOTS: [number, number][] = (() => {
  const plan: [number, number][] = [
    [8, 1],
    [12, 2],
    [15, 3],
    [19, 3],
    [22, 4],
    [26, 5],
    [30, 7],
  ];
  const c = (TREE_W - 1) / 2;
  const out: [number, number][] = [];
  for (const [y, n] of plan) {
    const hw = half(y) - 2;
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? c : Math.round(c - hw + (2 * hw * i) / (n - 1));
      out.push([x, y]);
    }
  }
  return out;
})();
