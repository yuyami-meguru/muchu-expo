/*
 * お正月モードの ドット絵（v0.54.0。2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）。
 * 1 文字 1 マス。「.」は 透明。色は 下の PAL（sprites.tsx の PAL に、はだ f・きなり e・明るい 赤 R を 足した もの。
 * sprites.tsx に 足すと、ほかの 絵が 別の 意味で 使って いる 字と ぶつかるので、ここだけの 表に した）。
 * お正月モードの あいだだけ 読みこむ（oshogatsu-parts.tsx の dynamic）
 */
export type Rows = readonly string[];
const PAL: Record<string, string> = { k: "#1f2547", w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12", r: "#e2453c", R: "#f0685c", y: "#f7d03a", e: "#ffe9a8", f: "#fbe3c4", b: "#3b5cc4", B: "#25398a", t: "#c99a52", T: "#8a5a22", s: "#7fd0f5", h: "#ee82b4" };
/** 白い 紙の とき（色を つける 前）：線は のこして、こい 色は うすい 灰、はだと 赤は もっと うすい 灰、ほかは 白 */
const paper = (c: string) => (c === "k" ? PAL.k : "GOTBdml".includes(c) ? PAL.l : "fhrRt".includes(c) ? "#e6ebf4" : PAL.w);

export type Drawn = { w: number; h: number; paths: readonly { fill: string; d: string }[] };
const cache = new Map<Rows, [Drawn?, Drawn?]>();
/** 絵ごと・色ごとに 1 本の 線に まとめる（1 回だけ 組み立てて おぼえる） */
export function drawn(rows: Rows, white = false): Drawn {
  const box = cache.get(rows) ?? [];
  const hit = box[white ? 1 : 0];
  if (hit) return hit;
  const by = new Map<string, string>();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const c = row[x];
      let run = 1;
      const fill = PAL[c] && (white ? paper(c) : PAL[c]);
      while (x + run < row.length && (row[x + run] === c || (white && fill && PAL[row[x + run]] && paper(row[x + run]) === fill))) run++;
      if (fill) by.set(fill, `${by.get(fill) ?? ""}M${x} ${y}h${run}v1h-${run}z`);
      x += run;
    }
  });
  const d: Drawn = { w: rows[0].length, h: rows.length, paths: [...by].map(([fill, p]) => ({ fill, d: p })) };
  box[white ? 1 : 0] = d;
  cache.set(rows, box);
  return d;
}

/** かどまつ（20×28） */
export const KADO: Rows = ["...........k........", "..........kwk.......", ".........kwyk.......", "........kwyGk.......", ".......kwygGk.......", "......kwyggGk.......", ".....kwykggGk.......", "....kwyGkggGk..k....", "...kwygGkggGk.kwk...", "...kyggGkGGGkkwyk...", "...kgggGkggGkwyGk...", "...kgggGkggGwygGk...", "...kgggGkggGkggGk...", "..kGGGGGkggGkggGGk..", ".kGklggGkggGkggGkGk.", "kGkkgGgGkGGGkgGGkkGk", "GGGGGggGkghGkGGGGGGG", "kGGGrGgGGhyhkgGrGGGk", "GkGryrgGGghGgGryrGgG", "GGGGrGGGGGGGGGGrGGGG", "kkGGtTttTttTttTtGGkk", "..kktTttTrrTttTtkk..", "...kyyyyrrrryyyyk...", "...kyyyyyrryyyyyk...", "...ktTttTrrTttTtk...", "...kyyyyryyryyyyk...", "...ktTttTttTttTtk...", "....kkkkkkkkkkkk...."];
/** しめかざり */
export const SHIME: Rows = ["........kkkkkk........", ".......krrrrrrk.......", "......krrwrrwrrk......", ".....krrrgGGkrrrk.....", "...kkkyrkooookrykkk...", ".kkggkkkoyooookkkggkk.", "kggGggykoyooookyggGggk", ".kgGGggkooooookggGGgk.", "..kgGGttkooooktTGGgk..", "..kttyyytkookytTytTk..", "..kyyTTTkkkkkktyttTk..", "..kTtttk..kk..kytTyk..", ".kTttyyk......kttTytk.", ".kttyTk........kTyttk.", ".ktyTttk......kyyttTk.", "..kyTtyk......ktttTk..", "..kTttytk....kTTTyyk..", "..kTtyTtykkkktyyyttk..", "...ktyTtyTtyTTttttk...", "...kkyTttyttyyTTTkk...", "..kwwkytttytTtyykwwk..", "..kwwkkkrrrrrrkkkwwk..", "...kwwk.ktytTk.kwwk...", "...kwwk.ktytTk.kwwk...", "....kk..ktytTk..kk....", ".........kkkk.........", "......................"];
/** かがみもち */
export const KAGAMI: Rows = ["..........kkkGGgk.......", ".........kkTkkGGk.......", "........kkooookk........", ".......kkoyooookk.......", ".......kkooooookk.......", ".......kkkooookkk.......", "......kkwwkookwlkk......", ".....kkwwwwkkwwllkk.....", "....kkwwwwwwwwwlllkk....", "....kkwwwwwwwwwlllkk....", ".....kkwwwwwwwwllkk.....", "....kwwkkkwwwwkkkllk....", "...kwwwwwwkkkkwwwlllk...", ".kkkwwwwwwwwwwwwwlllkkk.", "kggkwwwwwwwwwwwwwlllkggk", "kGkGkwwwwwwwwwwwwllwGkGk", ".k.kkwrrwwwwwwwwwwrrk.k.", "..kttttttttttttttttttk..", "..kTTTTTTTTTTTTTTTTTTk..", "...kkkTTttttttttttkkk...", ".....kTTtttddtttttk.....", ".....kTTttddddttttk.....", ".....kTTttddddttttk.....", ".....kTTttttttttttk.....", "......kkkkkkkkkkkk......"];
/** はごいたと はね */
export const HAGO: Rows = ["..kkkkkkkkk.......", ".khhhhhhhhhk......", ".khhhhhhhhhk......", ".khwwwwwwwhk......", ".khwwwwwwwhkk.k.k.", ".khwwrrrwwhkrkykbk", ".khwrrrrrwhkrryybk", ".khwrrrrrwhkkrybk.", ".khwrrrrrwhkkdddk.", ".khwwrrrwwhkkdddk.", ".khwwwwwwwhk.kkk..", ".khwwwwwwwhk......", ".khwwwwwwwhk......", ".khwbbbbbwhk......", ".khbbbbbbbhk......", ".khbbbbbbbhk......", "..kbbbbbbbk.......", "..kbbbbbbbk.......", "..khhhhhhhk.......", "..khhhhhhhk.......", "...kkttTkk........", "....kttTk.........", "....kttTk.........", "....kttTk.........", "....kttTk.........", "....kttTk.........", ".....kkk..........", ".................."];
/** ひつじ（2027 年の えと） */
export const HITSUJI: Rows = ["...........kkkk...........", "..........kwwwwk..........", ".......kkkwwllwwkkk.......", ".....kkwwwwlwwwwwwwkk.....", "....kwwwwwwwwwwwwllwwk....", "...kwwwwwwwwwwwwlwwwwwk...", "..kkkwwwwwwwwwwwwwwwwkkk..", ".kttTkwwwwwwwwwwwwwwkTttk.", ".ktkTtkwwwwwwwwwwwwktTktk.", ".kTttkwwwwwwwwwwwwwwkttTk.", ".kkkkwwwwwllllllwwwwwkkkk.", "kwwllwwwwwffffffwwwwwllwwk", "kwlwwwwkfkffffffkfkwlwwwwk", ".kwwwwwkfkffhhffkfkwwwwwk.", ".kwwwwwkhhfkffkfhhkwwwwwk.", "..kwwwwwkfffkkfffkwwwwwk..", "..kwwllwwkffffffkwwwwllk..", "..kwlwwwwwkkkkkkwwwwlwwk..", "..kwwwwwrrrryyrrrrwwwwwk..", "...kwwwwwwwwyOwwwwwwwwk...", "....kwwlllllkklllllwwk....", ".....kkkkdkwkkwkdkkkk.....", "........kkkk..kkkk........", ".........................."];
/** ぽちぶくろ（赤＝うめ・白＝たけ・黄＝まつ） */
export const POCHI_R: Rows = ["................", "..kkkkkkkkkkkk..", ".kwwwwwwwwwwwwk.", ".krrrrrrrrrrrrk.", ".krrrrrrrrrrrrk.", ".kOOOOOOOOOOOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrwwrrrOOk.", ".krrrrwwwwrrOOk.", ".krrrwwyywwrOOk.", ".krrrwwyywwrOOk.", ".krrrrwwwwrrOOk.", ".krrrrrwwrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", "..kkkkkkkkkkkk..", "................"];
export const POCHI_W: Rows = ["................", "..kkkkkkkkkkkk..", ".kllllllllllllk.", ".kwwwwwwwwwwwwk.", ".kwwwwwwwwwwwwk.", ".kllllllllllllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwgwwGwllk.", ".kwwwwggwgGwllk.", ".kwwwwwgGgwwllk.", ".kwwwgwGgwwwllk.", ".kwwwwgGwwwwllk.", ".kwwwwwGwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", "..kkkkkkkkkkkk..", "................"];
export const POCHI_Y: Rows = ["................", "..kkkkkkkkkkkk..", ".kwwwwwwwwwwwwk.", ".kyyyyyyyyyyyyk.", ".kyyyyyyyyyyyyk.", ".kooooooooooook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyggyyyook.", ".kyyyygGGgyyook.", ".kyyygGGGGgyook.", ".kyyyyyttyyyook.", ".kyyyygttgyyook.", ".kyyygGttGgyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", "..kkkkkkkkkkkk..", "................"];
/** あけた ぽちぶくろ（コインが のぞく） */
export const POCHI_R2: Rows = [".........kk.....", "........kyyk....", "....kk.kyyoyk...", "...kyykkyyoyk...", "..kyyoykkyykk...", "..kyyoyyykkyyk..", "..kkyyyyoyyyoyk.", ".kwwwwyyoyyyoyk.", ".kwwwwwyywwyywk.", ".kwwwwwwwwwwwwk.", ".kOOOOOOOOOOOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", ".krrrrrrrrrrOOk.", "..kkkkkkkkkkkk..", "................"];
export const POCHI_W2: Rows = [".........kk.....", "........kyyk....", "....kk.kyyoyk...", "...kyykkyyoyk...", "..kyyoykkyykk...", "..kyyoyyykkyyk..", "..kkyyyyoyyyoyk.", ".kllllyyoyyyoyk.", ".klllllyyllyylk.", ".kllllllllllllk.", ".kllllllllllllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", ".kwwwwwwwwwwllk.", "..kkkkkkkkkkkk..", "................"];
export const POCHI_Y2: Rows = [".........kk.....", "........kyyk....", "....kk.kyyoyk...", "...kyykkyyoyk...", "..kyyoykkyykk...", "..kyyoyyykkyyk..", "..kkyyyyoyyyoyk.", ".kwwwwyyoyyyoyk.", ".kwwwwwyywwyywk.", ".kwwwwwwwwwwwwk.", ".kooooooooooook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", ".kyyyyyyyyyyook.", "..kkkkkkkkkkkk..", "................"];
/** おしるこ */
export const SHIRUKO: Rows = ["...........l..........", ".......l..l....l......", "......l....l..l.......", ".......l.......l......", ".......k.......k......", "....kkkkkkkkkkkkkk....", "..kkrrrrrTTTTrrrrrkk..", ".krrTTwwwwwTTwwTTTrrk.", ".krTTTwwwlwwwwlwTTTrk.", ".krrTTTTTTTTwwwwTTrrk.", ".krrrrrrrTTTTrrrrrrrk.", "..kryyyyyyyyrrOOrrrk..", "..krrrrrrrrrrrOOrrrk..", "..krrrrrrrrrrrrrrrrk..", "...kkrrrrrrrrrrrrkk...", ".....kkrrrrrrrrkk.....", "......krrrrrrrrk......", ".......kkkkkkkk......."];
/** こづち */
export const KIZUCHI: Rows = [".kkkkkkkkkkkkkk...", "kTTttttttttttTTk..", "kTTyyyyyyyyyyTTk..", "kTTttttttttttTTk..", "kTTttttttttttTTk..", "kTTttttttttttTTk..", "kTTttttttttttTTk..", "kTTttttttttttTTk..", ".kkkkkkkttTkkkk...", ".......kttTk......", "........kttTk.....", "........kttTk.....", ".........kttTk....", ".........kttTk....", "..........kttTk...", "...........kkk...."];
/** かがみもちの ひび（KAGAMI の 上に 重ねる） */
export const HIBI: Rows = ["........................", "........................", "........................", "........................", "........................", "........................", "........................", "...........d............", ".......d....d...d.......", "........d..d...d........", "............dd..........", "............d...........", ".........d.d...d........", ".....dd...d.d.d..d......", "........dd..d..dd.......", "........................", "........................", "........................", "........................", "........................", "........................", "........................", "........................", "........................", "........................"];
/** ふじさん（172×46。まん中が てっぺん） */
export const FUJI: Rows = [
  "............................................................................................................................................................................",
  "................................................................................www..wwl..lll...............................................................................",
  "................................................................................wwwwwwwllllll...............................................................................",
  "..............................................................................wwwwwwwwwllllllll.............................................................................",
  ".............................................................................wwwwwwwwwwlllllllll............................................................................",
  "............................................................................wwwwwwwwwwwllllllllll...........................................................................",
  "..........................................................................wwwwwwwwwwwwwwlllllllllll.........................................................................",
  ".........................................................................wwwwwwwwwwwwwwwllllllllllll........................................................................",
  ".......................................................................wwwwwwwwwwwwwwwwwllllllllllllll......................................................................",
  "......................................................................wwwwwwwwwwwwwwwwwwlllllllllllllll.....................................................................",
  "....................................................................wwbbwwwwwwwwbbwwwwwwlllllllllllllllll...................................................................",
  "...................................................................wwwbbwwwwwwwwbbwwwwwwwlllllllllllllllll..................................................................",
  ".................................................................wwwbbbbwwwbwwwwbbbbwwwbwlllBBBBlllBllllBBBB................................................................",
  "...............................................................bwwwwbbbbwwwbwwwwbbbbwwwbwlllBBBBlllBllllBBBBll..............................................................",
  "..............................................................wbwwwwbbbbwwwbwwwwbbbbwwwbwlllBBBBlllBllllBBBBllB.............................................................",
  "............................................................bbbbwwwwbbbbbbbbwwwwbbbbbbbbwlBBBBBBBBBBBBllBBBBBBBBl...........................................................",
  "...........................................................bbbbbwwwwbbbbbbbbwwwwbbbbbbbbwwBBBBBBBBBBBBllBBBBBBBBll..........................................................",
  ".........................................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBB........................................................",
  ".......................................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBB......................................................",
  ".....................................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB....................................................",
  "....................................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...................................................",
  "..................................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.................................................",
  "................................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...............................................",
  "..............................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.............................................",
  ".............................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB............................................",
  "...........................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB..........................................",
  ".........................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB........................................",
  ".......................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB......................................",
  ".....................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB....................................",
  "...................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB..................................",
  "..................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.................................",
  "................................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...............................",
  "..............................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.............................",
  "............................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...........................",
  "..........................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.........................",
  "........................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.......................",
  "......................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.....................",
  "....................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...................",
  "..................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.................",
  ".................bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB................",
  "...............bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB..............",
  ".............bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB............",
  "...........bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB..........",
  ".........bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB........",
  ".......bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB......",
  ".....bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB....",
];
/** 初日の出 */
export const HI: Rows = [".............rrrrr.............", "..........rrrrrrrrrrr..........", "........RRRRRRRRrrrrrrr........", "......RRRRRRRRRRRRrrrrrrr......", ".....RRRRRRRRRRRRRRrrrrrrr.....", "....RRRRRRRRRRRRRRRRrrrrrrr....", "...RRRRRRRRRRRRRRRRRRrrrrrrr...", "...RRRRRRRRRRRRRRRRRRrrrrrrr...", "..RRRRRRRRRRRRRRRRRRRRrrrrrrr..", "..RRRRRRRRRRRRRRRRRRRRrrrrrrr..", ".rRRRRRRRRRRRRRRRRRRRRrrrrrrrr.", ".rRRRRRRRRRRRRRRRRRRRRrrrrrrrr.", ".rRRRRRRRRRRRRRRRRRRRRrrrrrrrr.", "rrRRRRRRRRRRRRRRRRRRRRrrrrrrrrr", "rrRRRRRRRRRRRRRRRRRRRRrrrrrrrrr", "rrRRRRRRRRRRRRRRRRRRRRrrrrrrrrr", "rrrRRRRRRRRRRRRRRRRRRrrrrrrrrrr", "rrrRRRRRRRRRRRRRRRRRRrrrrrrrrrr", ".rrrRRRRRRRRRRRRRRRRrrrrrrrrrr.", ".rrrrRRRRRRRRRRRRRRrrrrrrrrrrr.", ".rrrrrRRRRRRRRRRRRrrrrrrrrrrrr.", "..rrrrrrRRRRRRRRrrrrrrrrrrrrr..", "..rrrrrrrrrrrrrrrrrrrrrrrrrrr..", "...rrrrrrrrrrrrrrrrrrrrrrrrr...", "...rrrrrrrrrrrrrrrrrrrrrrrrr...", "....rrrrrrrrrrrrrrrrrrrrrrr....", ".....rrrrrrrrrrrrrrrrrrrrr.....", "......rrrrrrrrrrrrrrrrrrr......", "........rrrrrrrrrrrrrrr........", "..........rrrrrrrrrrr..........", ".............rrrrr............."];
/** かすみ（金の 雲） */
export const KASUMI: Rows = ["....eeeeeeeeeeeeeeeeeeeeeeee................", "....eeeeeeeeeeeeeeeeeeeeeeee................", "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee......", "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee......", "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee......", "..........eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", "..........eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"];
/** つる */
export const TSURU: Rows = ["kk..........kk..", "kwkk......kkwk..", "kwwwkk..kkwwwk..", ".kwwwwkkwwwwk...", "..kwwwwwwwwk....", "...kkwwwwkkkkk..", "..kdkwwwwwwwwkrk", "..kddkkwwwwkkkwk", "...kkk.kkkk...ko"];
