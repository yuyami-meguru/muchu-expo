"use client";

import type { CSSProperties } from "react";

/*
 * ドット絵の小物（学校のパンフレットの雰囲気。絵はここで 1 マスずつ描いたもの）。
 * 1 文字 = 1 マス。「.」は透明。色は PAL の文字で選ぶ。
 * 画面の側の部品にしてある（サーバーの部品だと、絵の中身が HTML と画面への受け渡しの 2 か所に入って重くなるため）。
 * 色ごとに 1 本の線（path）にまとめて描く（1 マスずつ四角を並べるより HTML がずっと小さい）
 */
const PAL: Record<string, string> = {
  k: "#1f2547", // 線（紺）
  w: "#ffffff",
  l: "#c9d3e6", // 明るい灰
  m: "#8a93ab", // 灰
  d: "#3b3f4f", // こい灰
  g: "#5fbe85", // 緑
  G: "#2f8f57", // こい緑
  o: "#f39a2b", // オレンジ
  O: "#c76a12",
  r: "#e2453c",
  y: "#f7d03a",
  b: "#3b5cc4", // 青
  B: "#25398a",
  t: "#c99a52", // 木（ギター）
  T: "#8a5a22",
  p: "#8e7cf0", // 紫
  s: "#7fd0f5", // 水色
  h: "#ee82b4", // ピンク（v0.45.0）
  c: "currentColor", // 布（CSS の color で色を変える。ひみつのホームの白いバンダナ）
};

type Rows = readonly string[];

type Drawn = { w: number; h: number; paths: { fill: string; d: string }[] };
/** 絵ごとに 1 回だけ組み立てる（同じ絵を何度出しても作り直さない） */
const drawn = new Map<Rows, Drawn>();

/** 横に続く同じ色のマスを 1 つの四角にし、色ごとに 1 本の path にまとめる。描きかけの行の長さがそろっていなくても、短い行は右を透明でうめる */
function draw(rows: Rows): Drawn {
  const hit = drawn.get(rows);
  if (hit) return hit;
  const byColor = new Map<string, string>();
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let run = 1;
      while (x + run < row.length && row[x + run] === c) run++;
      if (c !== "." && PAL[c]) byColor.set(PAL[c], `${byColor.get(PAL[c]) ?? ""}M${x} ${y}h${run}v1h-${run}z`);
      x += run;
    }
  });
  const d: Drawn = { w: Math.max(...rows.map((r) => r.length)), h: rows.length, paths: [...byColor].map(([fill, d]) => ({ fill, d })) };
  drawn.set(rows, d);
  return d;
}

/** 1 文字 1 マスの絵を描く（v0.33.0：ひみつのホームの空の飾りでも使うので外に出した） */
export function Pixels({ rows, size, label, style, className }: { rows: Rows; size: number; label?: string; style?: CSSProperties; className?: string }) {
  const { w, h, paths } = draw(rows);
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={(size * h) / w}
      shapeRendering="crispEdges"
      className={className}
      style={style}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {paths.map((p) => (
        <path key={p.fill} fill={p.fill} d={p.d} />
      ))}
    </svg>
  );
}

const CONTROLLER: Rows = [
  "...kkkkkkkkkkkk...",
  "..kggggggggggggk..",
  ".kggkggggggggkggk.",
  "kggkkkggggggkgkggk",
  "kgggkggggggggkgggk",
  "kggggggkkkkgggggggk",
  "kgggggkkggkkggggggk",
  "kggggkk....kkgggggk",
  ".kggk........kgggk.",
  "..kk..........kkk..",
];

const CAMERA: Rows = [
  "...kkkk...........",
  "..kmmmmk..........",
  "kkkkkkkkkkkkkkkkkk",
  "kddddddkkkkkddlldk",
  "kdddddkllllkddlldk",
  "kddddklkkkklkdddddk",
  "kddddklkbbklkdddddk",
  "kddddklkbbklkdddddk",
  "kddddklkkkklkdddddk",
  "kdddddkllllkddddddk",
  "kddddddkkkkdddddddk",
  "kkkkkkkkkkkkkkkkkkk",
];

const GUITAR: Rows = [
  "..........kk",
  ".........ktk",
  "........ktk.",
  ".......ktk..",
  "......ktk...",
  "..kkkktk....",
  ".ktttwkk....",
  "kttkwktk....",
  "ktkkkttk....",
  "kttktttk....",
  ".ktttTk.....",
  "..kkkk......",
];

const SNEAKER: Rows = [
  ".....kkkkk.......",
  "....kdddddk......",
  "....kdwdwdk......",
  "...kddwdwddkk....",
  "...kdddddddddkk..",
  "..kddddddddddddk.",
  ".kwwwwwwwwwwwwwwk",
  ".kkkkkkkkkkkkkkkk",
];

const SKATE: Rows = [
  "..kkkkkkkkkkkkkkkkkk..",
  ".kbbbbbbbbbbbbbbbbbbk.",
  "kbbbbbBbbbbbbbbBbbbbbk",
  ".kbbbbbbbbbbbbbbbbbbk.",
  "..kkkkkkkkkkkkkkkkkk..",
  "....kmk........kmk....",
  "....kkk........kkk....",
];

const NOTE: Rows = [
  "....kkkk",
  "....kppk",
  "....kpk.",
  "....kpk.",
  "....kpk.",
  ".kkkkpk.",
  "kppppk..",
  "kpppk...",
  ".kkk....",
];

const PAINT: Rows = [
  "..kkkkkkk...",
  ".kwwwwwwwk..",
  "kwrwwbwwwwk.",
  "kwwwwwwywwwk",
  "kwgwwkkwwwwk",
  "kwwwk..kwwk.",
  ".kwwwkkwwk..",
  "..kkkkkkk...",
];

// 夢中アワード用（トロフィー・王冠）
const TROPHY: Rows = [
  "..kkkkkkkkkk..",
  "kkkyywyyyyykkk",
  "k.kyywyyyyyk.k",
  "k.kyywyyyyyk.k",
  ".kkyywyyyyykk.",
  "..kyyyyyyyyk..",
  "...kyyyyyyk...",
  "....kOyyOk....",
  ".....kyyk.....",
  ".....kyyk.....",
  "....kkyykk....",
  "...kOOOOOOk...",
  "...kkkkkkkk...",
];

const CROWN: Rows = [
  "k.....k.....k",
  "kk...kyk...kk",
  "kyk.kyyyk.kyk",
  "kyykyyyyykyyk",
  "kyyyyyyyyyyyk",
  "kyyrryybbyyyk",
  "kyyyyyyyyyyyk",
  "kkkkkkkkkkkkk",
];

/** ルービックキューブ（3×3 の面を上から見た形） */
function cubeRows(): Rows {
  const cols = ["r", "y", "w", "b", "g", "o", "y", "r", "b"];
  const rows: string[] = [];
  for (let y = 0; y < 13; y++) {
    let line = "";
    for (let x = 0; x < 13; x++) {
      if (x % 4 === 0 || y % 4 === 0) line += "k";
      else line += cols[Math.floor(y / 4) * 3 + Math.floor(x / 4)];
    }
    rows.push(line);
  }
  return rows;
}

/**
 * 白いバンダナ（ひし形に広げた形。共通グッズ）。布は currentColor なので、CSS の color で好きな色に染められる。
 * ふち＝紺、内側の点線とまん中の花＝明るい灰（白い布の上でも、色の付いた布の上でも見える）
 */
function bandanaRows(n = 17): Rows {
  const c = (n - 1) / 2;
  const rows: string[] = [];
  for (let y = 0; y < n; y++) {
    let line = "";
    for (let x = 0; x < n; x++) {
      const d = Math.abs(x - c) + Math.abs(y - c);
      if (d > c) line += ".";
      else if (d === c) line += "k";
      else if (d === c - 3) line += x % 2 === 0 ? "l" : "c";
      else if (d <= 1) line += "l";
      else line += "c";
    }
    rows.push(line);
  }
  return rows;
}

/** きらっと光る印（ひみつのホームの札） */
const SPARKLE: Rows = [
  "....y....",
  "....y....",
  "...yyy...",
  "..yywyy..",
  "yyywwwyyy",
  "..yywyy..",
  "...yyy...",
  "....y....",
  "....y....",
];

/** バスケットボール（円と線を計算で描く） */
function ballRows(n = 16): Rows {
  const c = (n - 1) / 2;
  const rows: string[] = [];
  for (let y = 0; y < n; y++) {
    let line = "";
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d > c + 0.5) line += ".";
      else if (d > c - 0.6) line += "k";
      else if (Math.abs(x - c) < 0.6 || Math.abs(y - c) < 0.6) line += "k";
      else if (Math.abs(Math.hypot(x + c * 0.9, y - c) - c * 1.25) < 0.55) line += "k";
      else if (Math.abs(Math.hypot(x - n - c * 0.9 + 1, y - c) - c * 1.25) < 0.55) line += "k";
      else line += x + y > n ? "O" : "o";
    }
    rows.push(line);
  }
  return rows;
}

/** 小さなツリー（v0.38.0 ひみつのホームの「12 月のまど」） */
const TREE: Rows = [
  "......y......",
  ".....yyy.....",
  "......y......",
  ".....kgk.....",
  "....kgggk....",
  "...kggrggk...",
  "..kkgggggkk..",
  "...kgggygk...",
  "..kgbgggggk..",
  ".kkggggrggkk.",
  "..kgggggggk..",
  ".kggrgggbggk.",
  "kggggggyggggk",
  "kkkkkkkkkkkkk",
  ".....kTk.....",
  ".....kTk.....",
  "....kkkkk....",
];

/** マイク（v0.38.0 ひみつのホームの「ひみつの放送局」） */
const MIC: Rows = [
  "..kkkk..",
  ".kmlmlk.",
  "kmlmlmlk",
  "klmlmlmk",
  ".kmlmlk.",
  "..kkkk..",
  "..krrk..",
  "..kddk..",
  "..kddk..",
  "..kddk..",
  "..kddk..",
  "...kk...",
];

/** 「しろ」（v0.39.0。夢中ジャンプを走る、白紙の子。白いバンダナのはちまき。secret-jump.tsx の絵と同じ形） */
const SHIRO: Rows = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kwwwwwwwwwwwwwk..",
  "kwwklllllllllllk..",
  "kwk.kwwwwwwwwwwk..",
  ".k..kwwwwwkwwkwk..",
  "....kwwwwwkwwkwk..",
  "....kwwwwwwwwwwk..",
  "....kwwwwwwkkwwk..",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "......k....k......",
  "......k....k......",
  ".....kk....kk.....",
];

/** v0.40.0：しろのぼうけん（えらんで進むおはなしの本。しおりのひもつき） */
const BOOK: Rows = [
  ".kkkkkk..kkkkkk.",
  "kwwwwwwkkwwwwwwk",
  "kwllllwkkwllllwk",
  "kwwwwwwkkwwwwwwk",
  "kwlllwwkkwllllwk",
  "kwwwwwwkkwwwwwwk",
  "kwllllwkkwlllwwk",
  "kwwwwwwkkwwwwwwk",
  "kkkkkkkkkkkkkkkk",
  ".kssssssssssssk.",
  "..kkkkkkrkkkkk..",
  "........rr......",
  "........r.......",
];

/** v0.40.0：紙ずもう（白い紙のおすもうさん。まわしは赤） */
const SUMO: Rows = [
  "......kk......",
  ".....kddk.....",
  "....kkkkkk....",
  "...kwwwwwwk...",
  "..kwwkwwkwwk..",
  "..kwwwwwwwwk..",
  "...kwwkkwwk...",
  ".kkkkwwwwkkkk.",
  "kwwwwwwwwwwwwk",
  "kwwwwwwwwwwwwk",
  "krrrrrrrrrrrrk",
  "krrrrrkkrrrrrk",
  ".kwwwk..kwwwk.",
  ".kwwwk..kwwwk.",
  ".kkkkk..kkkkk.",
];

/** v0.40.0：白紙ふくわらい（目もまゆも口も、ちょっとずれた顔） */
const FUKU: Rows = [
  "....kkkkkk....",
  "..kkwwwwwwkk..",
  ".kwwkkwwwwwwk.",
  ".kwwwwwwwkkwk.",
  "kwwkwwwwwwwwwk",
  "kwwkwwwwwwkwwk",
  "kwwwwwwwwwkwwk",
  "kwwwwwwkwwwwwk",
  "kwrrwwwkkwwrrk",
  "kwwwwwwwwwwwwk",
  ".kwwkkkkwwwwk.",
  ".kwwwwwkwwwwk.",
  "..kkwwwwwwkk..",
  "....kkkkkk....",
];

/** v0.41.0：夢中万博クイズ（黄色いふきだしに「？」） */
const QUIZ: Rows = [
  "..kkkkkkkkkk..",
  ".kyyyyyyyyyyk.",
  "kyyyykkkyyyyyk",
  "kyyykyyykyyyyk",
  "kyyyyyyykyyyyk",
  "kyyyyyykyyyyyk",
  "kyyyyykyyyyyyk",
  "kyyyyykyyyyyyk",
  "kyyyyyyyyyyyyk",
  "kyyyyykyyyyyyk",
  ".kyyyyyyyyyyk.",
  "..kkkykkkkkk..",
  "....kyk.......",
  "....kk........",
];

/** v0.41.0：まちがいさがし（虫めがね） */
const LOUPE: Rows = [
  "...kkkkk.....",
  "..kswwsssk...",
  ".kswwsssssk..",
  "kswwssssssk..",
  "ksssssssssk..",
  "ksssssssssk..",
  "ksssssssssk..",
  ".ksssssssk...",
  "..ksssssk....",
  "...kkkkkTk...",
  "........kTTk.",
  ".........kTTk",
  "..........kk.",
];

/** v0.41.0：未来へのタイムカプセル（砂時計） */
const HOURGLASS: Rows = [
  "kkkkkkkkkkk",
  "kTTTTTTTTTk",
  ".kwwwwwwwk.",
  ".kyyyyyyyk.",
  "..kyyyyyk..",
  "...kyyyk...",
  "....kyk....",
  "....kyk....",
  "...kwywk...",
  "..kwwywwk..",
  ".kwwyyywwk.",
  ".kyyyyyyyk.",
  "kTTTTTTTTTk",
  "kkkkkkkkkkk",
];

/** v0.42.0：だるまさんがころんだ（赤いだるま） */
const DARUMA: Rows = [
  "....kkkkk....",
  "..kkrrrrrkk..",
  ".krrrrrrrrrk.",
  ".krrkkkkkrrk.",
  "krrkwwwwwkrrk",
  "krkwkwwwkwkrk",
  "krkwwwwwwwkrk",
  "krkwwkkkwwkrk",
  "krrkwwwwwkrrk",
  "krrrkkkkkrrrk",
  "krrryyyyyrrrk",
  ".krrryyyrrrk.",
  "..kkrrrrrkk..",
  "....kkkkk....",
];

/** v0.42.0：白紙きりえ（雪の結晶） */
const KIRIE: Rows = [
  "......b......",
  ".....bbb.....",
  "..b...b...b..",
  "...b.bbb.b...",
  "....b.b.b....",
  ".b.b.bsb.b.b.",
  "bbbbbsssbbbbb",
  ".b.b.bsb.b.b.",
  "....b.b.b....",
  "...b.bbb.b...",
  "..b...b...b..",
  ".....bbb.....",
  "......b......",
];

/** v0.42.0：夢中万博すごろく（さいころ） */
const DICE: Rows = [
  ".kkkkkkkkkkk.",
  "kwwwwwwwwwwwk",
  "kwkkwwwwwkkwk",
  "kwkkwwwwwkkwk",
  "kwwwwwwwwwwwk",
  "kwwwwrrrwwwwk",
  "kwwwwrrrwwwwk",
  "kwwwwrrrwwwwk",
  "kwwwwwwwwwwwk",
  "kwkkwwwwwkkwk",
  "kwkkwwwwwkkwk",
  "kwwwwwwwwwwwk",
  ".kkkkkkkkkkk.",
];

/** v0.43.0：しろのおきがえ（ぼうし） */
const HAT: Rows = [
  "....kkkkk....",
  "...kdddddk...",
  "...kdddddk...",
  "...kdddddk...",
  "...kdddddk...",
  "...krrrrrk...",
  "...krrrrrk...",
  "kkkkkkkkkkkkk",
  "kdddddddddddk",
  ".kkkkkkkkkkk.",
];

/** v0.43.0：5 びょうチャレンジ（ストップウォッチ） */
const WATCH: Rows = [
  ".....kkk.....",
  ".....kok.....",
  "....kkkkk....",
  "..kkwwwwwkk..",
  ".kwwwwwwwwwk.",
  ".kwwwwrwwwwk.",
  "kwwwwwrwwwwwk",
  "kwwwwwrwwwwwk",
  "kwwwwwrrrwwwk",
  ".kwwwwwwwwwk.",
  ".kwwwwwwwwwk.",
  "..kkwwwwwkk..",
  "....kkkkk....",
];

/** v0.43.0：あっちむいてホイ（ゆびさす手） */
const HAND: Rows = [
  ".....kkkkkkk..",
  "....kwwwwwwwk.",
  "....kwwwwwwwk.",
  "..kkkwwwwwkk..",
  ".kwwwkwwkkwk..",
  "kwwwwwwwwwwk..",
  "kwwwwwwwwwwk..",
  ".kwwwwwwwwk...",
  "..kwwwwwwk....",
  "...kkkkkk.....",
];

/** v0.44.0：白紙リバーシ（2 まいの丸い紙） */
const DISCS: Rows = [
  "...kkkkkkkk...",
  "..kkwwkkrrkk..",
  ".kwwwwwwkrrrk.",
  ".kwwwwwwkrrrk.",
  ".kwwwwwwkrrrk.",
  ".kwwwwwwkrrrk.",
  ".kwwwwwwkrrrk.",
  "..kkwwkkrrkk..",
  "...kkkkkkkk...",
];

/** v0.44.0：しろのおへや（家） */
const HOUSE: Rows = [
  ".....kkk.....",
  "....krrrk....",
  "...krrrrrk...",
  "..krrrrrrrk..",
  ".krrrrrrrrrk.",
  "kkkkkkkkkkkkk",
  ".kwwwwwwwwwk.",
  ".kwsswwwsswk.",
  ".kwwwwtttwwk.",
  ".kwwwwtttwwk.",
  ".kwwwwtttwwk.",
  ".kkkkkkkkkkk.",
];

/** v0.44.0：しろの花だん（はちの花） */
const SPROUT: Rows = [
  "....krk....",
  "...krrrk...",
  "...krrrk...",
  "....krk....",
  ".....g.....",
  "..g..g.g...",
  "...ggggg...",
  ".....g.....",
  ".kkkkkkkkk.",
  "..ktttttk..",
  "..ktttttk..",
  "...kkkkk...",
];

/** v0.45.0：しろのおでかけ（絵はがき） */
const POSTCARD: Rows = [
  "kkkkkkkkkkkkkkk",
  "ksssssswwwwwwwk",
  "kssyysswwwwkkwk",
  "kssyysswwwwkrkk",
  "kssssssswwwkkwk",
  "kGGssssswwwwwwk",
  "kGGGGsssllllwwk",
  "kggGGGGswwwwwwk",
  "kggggGGGlllllwk",
  "kgggggggwwwwwwk",
  "kkkkkkkkkkkkkkk",
];

/** v0.45.0：紙だまゴルフ（旗と、紙の玉） */
const GOLF: Rows = [
  "....krrr.....",
  "....krrrrrr..",
  "....krrrrrrr.",
  "....krrrrr...",
  "....krr......",
  "....k........",
  "....k........",
  "....k...kkk..",
  "....k..kwwwk.",
  ".ggGkGgkwlwk.",
  "gggkkkggkkkgg",
  ".ggggggggggg.",
];

/** v0.45.0：いろかさね（重ねた紙） */
const KASANE: Rows = [
  "......kkkkkkk",
  "......khhhhhk",
  "...kkkkkkkkhk",
  "...kooooookhk",
  "kkkkkkkkookhk",
  "kwwwwwwkookkk",
  "kwwwwwwkook..",
  "kwwwwwwkkkk..",
  "kwwwwwwk.....",
  "kwwwwwwk.....",
  "kkkkkkkk.....",
];

/** v0.45.0：白紙ロジック（マスと、えんぴつ） */
const LOGIC: Rows = [
  "..........kk.",
  ".........kkok",
  "kkkkkkkkkkook",
  "kdkwkdkwkook.",
  "kkkkkkkkook..",
  "kdkdkdkkyk...",
  "kkkkkkkkkk...",
  "kwkdkwkdk....",
  "kkkkkkkkk....",
  "kwkdkwkwk....",
  "kkkkkkkkk....",
];

/** v0.46.0：しろのつりぼり（さかな） */
const FISH: Rows = [
  "......kkkk......",
  "....kksssskk..kk",
  "..kksssssssskksk",
  ".kswksssssssssk.",
  "kssksssssbsssk..",
  "ksssssssbsssk...",
  ".kssssssbsssk...",
  "..kkssssssssskk.",
  "....kkssssssk.sk",
  "......kkkkkk..kk",
];

/** v0.46.0：紙つみタワー（つんだ紙） */
const TOWER: Rows = [
  "....kkkkkk....",
  "....khhhhk....",
  "...kkkkkkkk...",
  "...kyyyyyyk...",
  "..kkkkkkkkk...",
  "..kgggggggk...",
  "...kkkkkkkkk..",
  "...ksssssssk..",
  ".kkkkkkkkkkk..",
  ".krrrrrrrrrk..",
  "kkkkkkkkkkkkkk",
  "ktttttttttttTk",
  "kkkkkkkkkkkkkk",
];

/** v0.46.0：パラパラ工房（ノートのかど） */
const FLIP: Rows = [
  "...kkkkkkkkk.",
  "..kwwwwwwwwk.",
  ".kwwwwwwwwwk.",
  "kkkkkkkkkkwk.",
  "kwwwwwwwwkwk.",
  "kwwwkkwwwkwk.",
  "kwwkrrkwwkwk.",
  "kwwkrrkwwkk..",
  "kwwwkkwwwk...",
  "kwwwwwwwwk...",
  "kkkkkkkkkk...",
];

/** v0.46.0：しろのなぞとき（ふうとうと はてな） */
const NAZO: Rows = [
  "....kkkkk.....",
  "...kyyyyyk....",
  "...kykkkyk....",
  "......kyyk....",
  ".....kyyk.....",
  ".....kyk......",
  "kkkkkkkkkkkkkk",
  "kwkwwwwwwwwkwk",
  "kwwkwwwwwwkwwk",
  "kwwwkkwwkkwwwk",
  "kwwwwwkkwwwwwk",
  "kkkkkkkkkkkkkk",
];

/** v0.47.0：ドレミ あてっこ（すず） */
const BELL: Rows = [
  "......k......",
  ".....kyk.....",
  "....kyyyk....",
  "...kyywyyk...",
  "...kyyyyyk...",
  "..kyyyyyyyk..",
  "..kyyyyyyyk..",
  ".kyyyyyyyyyk.",
  "kkkkkkkkkkkkk",
  "kOOOOOOOOOOOk",
  "kkkkkkkkkkkkk",
  ".....kOk.....",
  "......k......",
];

/** v0.47.0：白紙ピンボール（玉と はじく板） */
const PINBALL: Rows = [
  ".kkkkkkkkkkk.",
  "kwwwwwwwwwwwk",
  "kwkkwwwwwkkwk",
  "kwkrkwwwkbkwk",
  "kwwkwwkkwkwwk",
  "kwwwwkllkwwwk",
  "kwwwwkllkwwwk",
  "kwwwwwkkwwwwk",
  "kkkkwwwwwkkkk",
  "kwwkkkwkkkwwk",
  ".kkkkkkkkkkk.",
];

/** v0.47.0：白紙めいろ（めいろと 旗） */
const MAZE: Rows = [
  "kkkkkkkkkkkkk",
  "kwwwkwwwwwwwk",
  "kwkwkwkkkkkwk",
  "kwkwwwkwwwkwk",
  "kwkkkkkwkwkwk",
  "kwwwwwwwkwwrk",
  "kkkkkkkwkkkrk",
  "kgwwwwwwwwwwk",
  "kkkkkkkkkkkkk",
];

/** v0.47.0：しろと しりとり（ことばの札） */
const SHIRI: Rows = [
  "kkkkkkk......",
  "kwwwwwk......",
  "kwkkkwk......",
  "kwwwwwkkkkkkk",
  "kwkkkwkhhhhhk",
  "kwwwwwkhkkkhk",
  "kkkkkkkhhhhhk",
  "......khkkkhk",
  "......khhhhhk",
  "......kkkkkkk",
];

/** v0.48.0：しろの クレープやさん（クレープ） */
const CREPE: Rows = [
  "....kkkkk....",
  "...kwwrrwk...",
  "..kwwrrrrwk..",
  ".kwwwrrwwhwk.",
  ".khwwwwwhwwk.",
  ".kkkkkkkkkkk.",
  "..ktttttttk..",
  "..kTtttttTk..",
  "...kttTttk...",
  "...kTtttTk...",
  "....kttTk....",
  ".....ktk.....",
  "......k......",
];

/** v0.48.0：紙けんだま（玉と けん） */
const KENDAMA: Rows = [
  "....kkkkk....",
  "...krrrrrk...",
  "..krwwrrrrk..",
  "..krwrrrrrk..",
  "..krrrrrrrk..",
  "...krrrrrk...",
  "....kkkkk....",
  "kk...ktk...kk",
  "ktkkkktkkkktk",
  "ktttttttttttk",
  "kkkkkktkkkkkk",
  ".....ktk.....",
  ".....kkk.....",
];

/** v0.48.0：とべ！紙ひこうき（紙ひこうき） */
const PLANE: Rows = [
  "............k",
  "..........kkk",
  "........kkwwk",
  "......kkwwwk.",
  "....kkwwwwwk.",
  "..kkwwwwwlk..",
  "kkwwwwwwllk..",
  ".kkkkwwlllk..",
  ".....kwllk...",
  "......klk....",
  "......kk.....",
  ".......k.....",
  ".............",
];

/** v0.48.0：白紙ごま（8 色の こま） */
const KOMA: Rows = [
  "......k......",
  "......k......",
  "..kkkkkkkkk..",
  ".kroygsbphrk.",
  "kkkkkkkkkkkkk",
  ".kwwwwwwwwwk.",
  "..kwwwwwwwk..",
  "...kwwwwwk...",
  "....kwwwk....",
  ".....kwk.....",
  "......k......",
];

/** v0.48.0：白紙せんろ（でんしゃ） */
const TRAIN: Rows = [
  ".kkk...kkkkk.",
  ".kdk...kbbbk.",
  "kkkkkkkkbbbk.",
  "krrrrrrkwwwk.",
  "krrrrrrkwwwk.",
  "kkkkkkkkkkkkk",
  ".kmk.kmk.kmk.",
  "..k...k...k..",
  "kkkkkkkkkkkkk",
  ".t..t..t..t..",
];

/** v0.48.0：しろと かるた（かるたの ふだ） */
const KARUTA: Rows = [
  "....kkkkkkkk.",
  "....khhhhhhk.",
  "kkkkkkkkhhhk.",
  "kwwwwwwkhhhk.",
  "kwkkkkwkhhhk.",
  "kwkrrkwkhhhk.",
  "kwkrrkwkhhhk.",
  "kwkkkkwkkkkk.",
  "kwwwwwwk.....",
  "kwwkkwwk.....",
  "kwwwwwwk.....",
  "kkkkkkkk.....",
];

/** v0.49.0：白紙だこ（たこ） */
const TAKO: Rows = [
  "......k......",
  ".....krk.....",
  "....krrbk....",
  "...krrrbbk...",
  "..krrrrbbbk..",
  ".kkkkkkkkkkk.",
  "..kyyyygggk..",
  "...kyyyggk...",
  "....kyygk....",
  ".....kyk.....",
  "......k......",
  "......k......",
  ".....hko.....",
];

/** v0.49.0：しろと はねつき（はねと はごいた） */
const HANE: Rows = [
  "..r.y.b.kkkk.",
  "..rryybbkhhhk",
  "...ryyb.khhhk",
  "....kdk.khwhk",
  "....ddd.khhhk",
  "....kdk.khwhk",
  "........khhhk",
  "........khhhk",
  ".........kTk.",
  ".........kTk.",
  ".........kTk.",
  ".........kkk.",
];

/** v0.49.0：しろと おはじき（おはじき 3 つ） */
const OHAJIKI: Rows = [
  ".kkk.........",
  "kwssk........",
  "ksssk...kkk..",
  "ksssk..kwhhk.",
  ".kkk...khhhk.",
  ".......khhhk.",
  "........kkk..",
  "...kkk.......",
  "..kwyyk......",
  "..kyyyk......",
  "..kyyyk......",
  "...kkk.......",
];

/** v0.49.0：おせちの じゅうばこ（じゅうばこ） */
const JUBAKO: Rows = [
  "..kkkkkkkkk..",
  "..krrrrrrrk..",
  "..kkkkkkkkk..",
  "..kdddddddk..",
  "..kdyddhddk..",
  "..kkkkkkkkk..",
  "..krrrrrrrk..",
  "..krryrrrrk..",
  "..kkkkkkkkk..",
  "..kdddddddk..",
  "..kdddhdddk..",
  "..kkkkkkkkk..",
];

/** v0.49.0：白紙タングラム（4 つの 三角） */
const TANGRAM: Rows = [
  "kkkkkkkkkkkkk",
  "kkrrrrrrrrrkk",
  "kykrrrrrrrkbk",
  "kyykrrrrrkbbk",
  "kyyykrrrkbbbk",
  "kyyyykrkbbbbk",
  "kyyyyykbbbbbk",
  "kyyyykgkbbbbk",
  "kyyykgggkbbbk",
  "kyykgggggkbbk",
  "kykgggggggkbk",
  "kkgggggggggkk",
  "kkkkkkkkkkkkk",
];

/** v0.49.0：しろの ねんがじょう（はがきと 日の出） */
const NENGA: Rows = [
  ".kkkkkkkkkkk.",
  ".kwwwwwwwwwk.",
  ".kwwwrrrwwwk.",
  ".kwwrrrrrwwk.",
  ".kwwrrrrrwwk.",
  ".kwwwrrrwwwk.",
  ".kwwwwwwwwwk.",
  ".kwgwwwwwgwk.",
  ".kgggwwwgggk.",
  ".kwkwwwwwkwk.",
  ".kwwwwwwwwwk.",
  ".kwkkkkkkkwk.",
  ".kkkkkkkkkkk.",
];

/** v0.50.0：まねっこ ドレミ（3 つの すず） */
const BELLS: Rows = [
  "..k...k...k..",
  ".kTk.kTk.kTk.",
  ".krk.kgk.kbk.",
  "krrrkgggkbbbk",
  "krrrkgggkbbbk",
  "kkkkkkkkkkkkk",
  ".kdk.kdk.kdk.",
];

/** v0.50.0：しろと もちつき（うすと きね） */
const USU: Rows = [
  ".........kkk.",
  "........kTTTk",
  ".........kkk.",
  "........kTk..",
  ".......kTk...",
  "......kTk....",
  "..kkkkkkkkk..",
  "..kwwwwwwwk..",
  ".kTTTTTTTTTk.",
  ".kTtTTTTTtTk.",
  "..kTTTTTTTk..",
  "..kTTTTTTTk..",
  "..kkkkkkkkk..",
];

/** v0.50.0：白紙だるまおとし（だるまと だん） */
const OTOSHI: Rows = [
  "....kkkkk....",
  "...krrrrrk...",
  "..krwwwwwrk..",
  "..krwkwkwrk..",
  "..krwwwwwrk..",
  "..krrrrrrrk..",
  "...kkkkkkk...",
  "..kgggggggk..",
  "..kkkkkkkkk..",
  "..kbbbbbbbk..",
  "..kkkkkkkkk..",
  "..kyyyyyyyk..",
  "..kkkkkkkkk..",
];

/** v0.50.0：白紙ひとふで（ひとふでの いえ） */
const HITOFUDE: Rows = [
  "......b......",
  ".....b.b.....",
  "....b...b....",
  "...b.....b...",
  "..bbbbbbbbb..",
  "..bb.....bb..",
  "..b.b...b.b..",
  "..b..b.b..b..",
  "..b...b...b..",
  "..b..b.b..b..",
  "..b.b...b.b..",
  "..bb.....bb..",
  "..rbbbbbbbb..",
];

/** v0.50.0：どこかな？（そうがんきょう） */
const DOKOKA: Rows = [
  ".kkkk...kkkk.",
  "kddddkkkddddk",
  "kddddk.kddddk",
  "kddddk.kddddk",
  "kkkkkk.kkkkkk",
  "ksssk...ksssk",
  "kswsk...kswsk",
  "ksssk...ksssk",
  ".kkk.....kkk.",
];

/** v0.50.0：しろの ゆきだるま（ゆきだるま） */
const YUKI: Rows = [
  ".....kkk.....",
  "....kbbbk....",
  "...kkkkkkk...",
  "...kwwwwwk...",
  "...kwkwkwk...",
  "...kwwowwk...",
  "..krrrrrrrk..",
  "..kwwwwwwwk..",
  ".kwwwwkwwwwk.",
  ".kwwwwwwwwwk.",
  ".kwwwwkwwwwk.",
  "..kwwwwwwwk..",
  "...kkkkkkk...",
];

/** v0.51.0：白紙かきぞめ（ふでと はんこ） */
const FUDE: Rows = [
  "..........kkk",
  ".........kTTk",
  "........kTTk.",
  ".......kTTk..",
  "......kTTk...",
  ".....kTTk....",
  "....kllk.....",
  "...kwwlk.....",
  "...kwdk..kkkk",
  "..kddk...krrk",
  "..kdk....krwk",
  "..kk.....krrk",
  ".........kkkk",
];

/** v0.51.0：白紙おりがみ（おりづる） */
const ORIGAMI: Rows = [
  "......k......",
  ".....khk.....",
  "....khhhk....",
  "k..khhhhhk..k",
  "kk.khhhhhk.kk",
  "khkkhhhhhkkhk",
  ".khhhhhhhhhk.",
  "..khhhhhhhk..",
  "...kkkkkkk...",
];

/** v0.51.0：しろの プレゼントくばり（プレゼントの はこ） */
const PRESENT: Rows = [
  "..kk.....kk..",
  ".kyyk...kyyk.",
  "..kyyk.kyyk..",
  "...kyykyyk...",
  "kkkkkkykkkkkk",
  "krrrrryrrrrrk",
  "kkkkkkykkkkkk",
  ".krrrryrrrrk.",
  ".krrrryrrrrk.",
  ".kyyyyyyyyyk.",
  ".krrrryrrrrk.",
  ".kkkkkkkkkkk.",
];

/** v0.51.0：白紙ころころ（玉と さかみちと すず） */
const KOROKORO: Rows = [
  "..kk.........",
  ".krrk........",
  ".krrk........",
  "..kkkk.......",
  "....TTkk.....",
  "......TTkk...",
  "........TTkk.",
  ".........kkTT",
  ".......kkTT..",
  ".....kkTT....",
  "..k.kTT......",
  ".kyk.........",
  "kyyyk........",
  "kkkkk........",
];

/** v0.51.0：しろの がっしょうだん（うたう ふたり） */
const GASSHO: Rows = [
  ".kkkkk.kkkkk.",
  "krrrrrkgggggk",
  "kwwwwwkwwwwwk",
  "kwkwkwkwkwkwk",
  "kwwwwwkwwwwwk",
  "kwwhwwkwwhwwk",
  "kwwwwwkwwwwwk",
  ".kkkkk.kkkkk.",
];

/** v0.51.0：しろと ホッケー（マレットと パック） */
const HOCKEY: Rows = [
  "..kkkkk......",
  ".kbbbbbk.....",
  "kbbkkkbbk....",
  "kbkBBBkbk....",
  "kbkBBBkbk....",
  "kbbkkkbbk....",
  ".kbbbbbk.....",
  "..kkkkk..kkk.",
  "........kdddk",
  "........kdddk",
  ".........kkk.",
];

/** v0.52.0：しろの おおそうじ（ほうきと ほこり） */
const HOUKI: Rows = [
  ".....T.......",
  ".....T.......",
  ".....T.......",
  ".....T.......",
  "....kkk......",
  "...kyyyk.....",
  "..kyyyyyk....",
  ".kyyyyyyyk...",
  ".kyOyOyOyk..l",
  ".kkkkkkkkk.ll",
];

/** v0.52.0：しろの スケート（スケートぐつ） */
const ICESKATE: Rows = [
  "...kkkk......",
  "...kwwk......",
  "...kwrk......",
  "...kwwk......",
  "...kwrkkkk...",
  "...kwwwwwwk..",
  "...kwwwwwwwk.",
  "...kkkkkkkkk.",
  ".....m...m...",
  "..mmmmmmmmmm.",
];

/** v0.52.0：しろの コップけんばん（水の 量が ちがう コップ） */
const KOPPU: Rows = [
  "kwwk.kwwk.kwwk",
  "kwwk.kwwk.kssk",
  "kwwk.kssk.kssk",
  "kssk.kssk.kssk",
  "kssk.kssk.kssk",
  "kkkk.kkkk.kkkk",
];

/** v0.52.0：白紙たけとんぼ（はねと じく） */
const TAKETOMBO: Rows = [
  ".kkkkk.kkkkk.",
  "kwttttkttttwk",
  ".kkkkkTkkkkk.",
  "......T......",
  "......T......",
  "......T......",
  "......T......",
  "......T......",
  "......T......",
];

/** v0.52.0：白紙はんこ（はんこと しゅいろの あと） */
const HANKO: Rows = [
  "...kkk.......",
  "..kTtTk......",
  "..kTtTk......",
  "..kTtTk......",
  ".kkkkkkk.....",
  ".kwwwwwk.....",
  ".kwwwwwk.....",
  ".krrrrrk.rrr.",
  ".kkkkkkkrwwwr",
  "........rwrwr",
  "........rwwwr",
  ".........rrr.",
];

/** v0.52.0：しろの だんごや（だんご 2 本） */
const DANGO: Rows = [
  "..t.....t..",
  ".kkk...kkk.",
  "khhhk.krrrk",
  "khhhk.krrrk",
  ".kkk...kkk.",
  "kwwwk.kyyyk",
  "kwwwk.kyyyk",
  ".kkk...kkk.",
  "kgggk.kbbbk",
  "kgggk.kbbbk",
  ".kkk...kkk.",
  "..t.....t..",
  "..T.....T..",
];

/** v0.53.0：しろの でんしゃ（でんしゃの 正面） */
const DENSHA: Rows = [
  "..kkkkkkkk..",
  ".kwwwyywwwk.",
  "kwkkkkkkkkwk",
  "kwksskksskwk",
  "kwksskksskwk",
  "kwkkkkkkkkwk",
  "kbbbbbbbbbbk",
  "krrrrrrrrrrk",
  "kywwwwwwwwyk",
  "kkkkkkkkkkkk",
  ".kk.k..k.kk.",
];

/** v0.53.0：もぐもぐ もぐら（あなから かおを だした もぐら） */
const MOGURA: Rows = [
  "....kkkkk....",
  "...kTTTTTk...",
  "..kTkTTTkTk..",
  "..kTTThTTTk..",
  "..kTTwwwTTk..",
  "..kTTTTTTTk..",
  ".khkTTTTTkhk.",
  "kkkkkkkkkkkkk",
  "kGGGGGGGGGGGk",
  ".kkkkkkkkkkk.",
];

/** v0.53.0：白紙まんげきょう（のぞいた もよう） */
const MANGEKYO: Rows = [
  "...kkkkk...",
  ".kkrsysrkk.",
  ".kryswsyrk.",
  "krsyghgysrk",
  "kyswgwgwsyk",
  "kswhwywhwsk",
  "kyswgwgwsyk",
  "krsyghgysrk",
  ".kryswsyrk.",
  ".kkrsysrkk.",
  "...kkkkk...",
];

/** v0.53.0：しろの かげえ（あかりと うさぎの かげ） */
const KAGEE: Rows = [
  "......yyyyyyyy",
  "....yyyykyykyy",
  "kk.yyyyykyykyy",
  "kykyyyyykkkkyy",
  "kyykyyyykkkkyy",
  "kykyyyyykkkkky",
  "kk.yyyyykkkkkk",
  "....yyyykkkkkk",
  "......yyyyyyyy",
];

/** v0.53.0：ねこが ねてるよ（まるく なって ねている ねこ） */
const NEKO: Rows = [
  "..........bbb.",
  "...........b..",
  ".kk..kk...bbb.",
  ".kwkkwk.......",
  "kwwwwwwkkkk...",
  "kwkwwkwwwwwk..",
  "kwwhhwwwwwwwk.",
  ".kwwwwwwwwwkwk",
  "..kkkkkkkkkkk.",
];

/** v0.53.0：しろの てじな（ぼうしと ほしと つえ） */
const TEJINA: Rows = [
  "......y......",
  ".....yyy..l..",
  "......y..l...",
  "..kkkkkkk....",
  "..kpppppk....",
  "..kpppppk....",
  "..krrrrrk....",
  "..kpppppk....",
  "kkkkkkkkkkk..",
  "kpppppppppk..",
  ".kkkkkkkkk...",
];

// v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）：じょやの かね・とりい・かどまつ
const KANE: Rows = [
  "....kkkkk....",
  "....k...k....",
  "...kkkkkkk...",
  "..kgGGGGGGk..",
  "..kgGyGyGGk..",
  "..kgGGGGGGk..",
  "..kkkkkkkkk..",
  "..kgGGGGGGk..",
  "..kgGyyyGGk..",
  "..kgGyyyGGk..",
  ".kgGGGGGGGGk.",
  ".kkkkkkkkkkk.",
];
const TORII: Rows = [
  "k...........k",
  "kkkkkkkkkkkkk",
  "krrrrrrrrrrrk",
  ".kkkrkkkrkkk.",
  "...krk.krk...",
  ".kkkrkkkrkkk.",
  ".krrrrrrrrrk.",
  ".kkkrkkkrkkk.",
  "...krk.krk...",
  "...krk.krk...",
  "...krk.krk...",
  "..kkkk.kkkk..",
];
const KADOMATSU: Rows = [
  "......kk.....",
  ".....kwgk....",
  "..kk.kggk....",
  ".kwgkkggkkk..",
  ".kggkkggkwgk.",
  ".kggkkggkggk.",
  "kGggkkggkggGk",
  "GGggGkggGggGG",
  ".GGGGGGGGGGG.",
  "..krrrrrrrk..",
  "..kttttttTk..",
  "..kyyyyyyyk..",
  "..kttttttTk..",
  "..kkkkkkkkk..",
];

export const SPRITES = {
  controller: CONTROLLER,
  camera: CAMERA,
  guitar: GUITAR,
  sneaker: SNEAKER,
  skate: SKATE,
  note: NOTE,
  paint: PAINT,
  trophy: TROPHY,
  crown: CROWN,
  cube: cubeRows(),
  ball: ballRows(),
  bandana: bandanaRows(),
  sparkle: SPARKLE,
  tree: TREE,
  mic: MIC,
  shiro: SHIRO,
  book: BOOK,
  sumo: SUMO,
  fuku: FUKU,
  quiz: QUIZ,
  loupe: LOUPE,
  hourglass: HOURGLASS,
  daruma: DARUMA,
  kirie: KIRIE,
  dice: DICE,
  hat: HAT,
  watch: WATCH,
  hand: HAND,
  discs: DISCS,
  house: HOUSE,
  sprout: SPROUT,
  postcard: POSTCARD,
  golf: GOLF,
  kasane: KASANE,
  logic: LOGIC,
  fish: FISH,
  tower: TOWER,
  flip: FLIP,
  nazo: NAZO,
  bell: BELL,
  pinball: PINBALL,
  maze: MAZE,
  shiri: SHIRI,
  crepe: CREPE,
  kendama: KENDAMA,
  plane: PLANE,
  koma: KOMA,
  train: TRAIN,
  karuta: KARUTA,
  tako: TAKO,
  hane: HANE,
  ohajiki: OHAJIKI,
  jubako: JUBAKO,
  tangram: TANGRAM,
  nenga: NENGA,
  bells: BELLS,
  usu: USU,
  otoshi: OTOSHI,
  hitofude: HITOFUDE,
  dokoka: DOKOKA,
  yuki: YUKI,
  fude: FUDE,
  origami: ORIGAMI,
  present: PRESENT,
  korokoro: KOROKORO,
  gassho: GASSHO,
  hockey: HOCKEY,
  houki: HOUKI,
  iceskate: ICESKATE,
  koppu: KOPPU,
  taketombo: TAKETOMBO,
  hanko: HANKO,
  dango: DANGO,
  densha: DENSHA,
  mogura: MOGURA,
  mangekyo: MANGEKYO,
  kagee: KAGEE,
  neko: NEKO,
  tejina: TEJINA,
  kane: KANE,
  torii: TORII,
  kadomatsu: KADOMATSU,
} as const;

export type SpriteName = keyof typeof SPRITES;

export function Sprite({ name, size = 64, label, style, className }: { name: SpriteName; size?: number; label?: string; style?: CSSProperties; className?: string }) {
  return <Pixels rows={SPRITES[name]} size={size} label={label} style={style} className={className} />;
}
