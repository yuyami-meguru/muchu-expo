/*
 * v0.40.0（2026-12-01 ユーザー「10 周目も足す」）：しろのぼうけん（secret-story.tsx）の中身。
 * ページ（場面の絵・文・えらぶ道）と、8 つ＋ひみつのおわり、場面のドット絵の表。
 * - 万博が終わった次の日、しずかになった会場で、白い紙の子「しろ」が「自分の夢中の色」をさがして歩く。
 *   1 回の通しで、えらぶのは 4〜5 回（ひみつの道は 2 回）。道は合流する。ページは 29（おわり 9 をふくむ）
 * - おわりでは、しろの白いバンダナが 8 色（ドレミファソラシドの順）のどれかに染まる。
 *   8 つ全部を見た人だけ、さいしょのページに「白い ページを めくる」があらわれて、ひみつの「まっしろのおわり」へ行ける
 * - 場所は、サイトの地図に出ている所（正門・受付・知育館の 2 階のロビー＝ステージ、3 階＝個人展示・大食堂の押し花と射的（このおはなしでは「まとあて」）・
 *   小食堂の茶屋・焼きそば・エンカレマルシェ・クラフトセンターの音楽室・藤棚・ファイヤーサークル・バス停）。
 *   しゃべるやかん・ひとりでにあくピアノ…は、おはなしの中のふしぎ。サイトに無い事実（数・人の名前・アンケートの答え）は書かない。
 *   まとあては、まとだけを描く（しろは紙をまるめた玉をなげる）
 * - 文は、ことばのまとまりの間に空白（分かち書き。CSS の keep-all で、空白と「、」の所でだけ折り返す）。
 *   数と単位のあいだは、折り返さない空白（NBSP。ソースには、その字をそのまま書いてある）
 * - 絵：1 文字＝1 マス。色の文字は sprites.tsx の PAL と同じ（k 紺の線・w 白・l 明るい灰・m 灰・d こい灰・g 緑・G こい緑・o オレンジ・O こいオレンジ・
 *   r 赤・y 黄・b 青・B こい青・t 木・T こい木・p 紫・s 水色・c ＝ CSS の color）。描くのは sprites.tsx の Pixels。
 *   場面は横 120・たて 60 マス（見開きでは、左右 6 マスずつ切って 108×81。上の空・かべが広くなる。y が 60 より上のお日さま・時計は、見開きだけに見える）。x は絵のまん中、y は下からの高さ（地面は 0〜10）
 */
import type { SpriteName } from "@/components/pixel/sprites";

export type Rows = readonly string[];

/* ───── おわり ───── */

export type EndId = "red" | "orange" | "yellow" | "green" | "sky" | "blue" | "purple" | "pink" | "white";
export type EndDef = {
  id: EndId;
  /** 色の名前（一覧の札） */
  name: string;
  /** 見出し（「赤の おわり」） */
  title: string;
  color: string;
  /** 場面の地（その色をうすく） */
  soft: string;
  /** チャイムの高さ（ド＝0 … 高いド＝12） */
  note: number;
};
export const ENDS: readonly EndDef[] = [
  { id: "red", name: "赤", title: "赤の おわり", color: "#e2453c", soft: "#f8d1ce", note: 0 },
  { id: "orange", name: "オレンジ", title: "オレンジの おわり", color: "#f39a2b", soft: "#fce6ca", note: 2 },
  { id: "yellow", name: "黄色", title: "黄色の おわり", color: "#f7d03a", soft: "#fdf3ce", note: 4 },
  { id: "green", name: "緑", title: "緑の おわり", color: "#5fbe85", soft: "#d7efe1", note: 5 },
  { id: "sky", name: "水色", title: "水色の おわり", color: "#7fd0f5", soft: "#dff3fd", note: 7 },
  { id: "blue", name: "青", title: "青の おわり", color: "#3b5cc4", soft: "#ced6f0", note: 9 },
  { id: "purple", name: "紫", title: "紫の おわり", color: "#8e7cf0", soft: "#e3defb", note: 11 },
  { id: "pink", name: "ピンク", title: "ピンクの おわり", color: "#ee82b4", soft: "#fbe0ec", note: 12 },
  { id: "white", name: "白", title: "まっしろの おわり", color: "#ffffff", soft: "#f6f7fb", note: 12 },
];
/** 8 つのおわり（ひみつの白をのぞく。ドレミファソラシドの順） */
export const NORMAL_ENDS: readonly EndId[] = ["red", "orange", "yellow", "green", "sky", "blue", "purple", "pink"];
export const endOf = (id: EndId) => ENDS.find((e) => e.id === id) ?? ENDS[0];

/* ───── ドット絵 ───── */

/**
 * しろ（白い紙の子。sprites.tsx の SHIRO と同じ形）。c＝バンダナの上の段、C＝下の段。
 * 白いバンダナのときは c→白・C→うすい灰（顔と分ける）。色がついたら、2 段とも CSS の color
 */
const STAND: Rows = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kccccccccccccck..",
  "kcckCCCCCCCCCCCk..",
  "kck.kwwwwwwwwwwk..",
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
/** ばんざい（にこにこの目・手を上げる・足をひらく。おわりのページ） */
const YAY: Rows = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kccccccccccccck..",
  "kcckCCCCCCCCCCCk..",
  "kck.kwwwwwwwwwwk..",
  ".k..kwwwkwwwkwwk..",
  "...kkwwkwkwkwkwkk.",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwkwkwwwk..",
  "....kwwwwwkwwwwk..",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  ".....k......k.....",
  "....k........k....",
  "...kk........kk...",
];
/** すわって、うとうと（目をとじる。足は短く） */
const SIT: Rows = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kccccccccccccck..",
  "kcckCCCCCCCCCCCk..",
  "kck.kwwwwwwwwwwk..",
  ".k..kwwwwwwwwwwk..",
  "....kwwwwkkwkkwk..",
  "....kwwwwwwwwwwk..",
  "....kwwwwwwkwwwk..",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  ".....kk....kk.....",
];
const white = (r: Rows): Rows => r.map((s) => s.replace(/c/g, "w").replace(/C/g, "l"));
const dyed = (r: Rows): Rows => r.map((s) => s.replace(/C/g, "c"));
export type Pose = "stand" | "yay" | "sit";
/** しろの絵（w＝白いバンダナ・c＝色のバンダナ） */
export const SHIRO: Record<Pose, { w: Rows; c: Rows }> = {
  stand: { w: white(STAND), c: dyed(STAND) },
  yay: { w: white(YAY), c: dyed(YAY) },
  sit: { w: white(SIT), c: dyed(SIT) },
};

/** 正門（2 本の門柱。左に表札、右にとじた門の柵） */
const GATE: Rows = [
  "kkkkkk....................kkkkkk",
  "kwwwwk....................kwwwwk",
  "kkkkkk....................kkkkkk",
  ".kllk......................kllk.",
  ".kwwk......................kllk.",
  ".kwwk......................kllk.",
  ".kwwk......................kllk.",
  ".kllk......................kllk.",
  ".kllk.............kkkkkkkkkkllk.",
  ".kllk.............k.k.k.k.kkllk.",
  ".kllk.............k.k.k.k.kkllk.",
  ".kllk.............k.k.k.k.kkllk.",
  ".kllk.............k.k.k.k.kkllk.",
  ".kllk.............k.k.k.k.kkllk.",
  ".kllk.............kkkkkkkkkkllk.",
  "kkkkkk....................kkkkkk",
];
/** 受付のつくえと、立てた地図（あちこちに色の点） */
const DESK: Rows = [
  ".....kkkkkkkkkk.......",
  ".....kwrwwswwyk.......",
  ".....kwwgwwbwwk.......",
  ".....kpwwwowwrk.......",
  ".....kkkkkkkkkk.......",
  "kkkkkkkkkkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwwwwwwwwwk",
  "kllllllllllllllllllllk",
  "kkkkkkkkkkkkkkkkkkkkkk",
  ".kk................kk.",
  ".kk................kk.",
];
/** 知育館（3 階だての校舎。1 階のまん中に入口） */
const SCHOOL: Rows = [
  "..kkkkkkkkkkkkkkkkkkkkkkkkkk..",
  ".kmmmmmmmmmmmmmmmmmmmmmmmmmmk.",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwwwwwwwwwwwwwwwwwk",
  "kwwkkkkwkkkkwkkkkwkkkkwkkkkwwk",
  "kwwksskwksskwksskwksskwksskwwk",
  "kwwksskwksskwksskwksskwksskwwk",
  "kwwkkkkwkkkkwkkkkwkkkkwkkkkwwk",
  "kwwwwwwwwwwwwwwwwwwwwwwwwwwwwk",
  "kwwkkkkwkkkkwkkkkwkkkkwkkkkwwk",
  "kwwksskwksskwksskwksskwksskwwk",
  "kwwksskwksskwksskwksskwksskwwk",
  "kwwkkkkwkkkkwkkkkwkkkkwkkkkwwk",
  "kwwwwwwwwwwwwwwwwwwwwwwwwwwwwk",
  "kwwkkkkwkkkkwkkkkwkkkkwkkkkwwk",
  "kwwksskwksskwkTTkwksskwksskwwk",
  "kwwksskwksskwkTTkwksskwksskwwk",
  "kwwkkkkwkkkkwkTTkwkkkkwkkkkwwk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
];
/** まとあての、まと（赤と白の輪。台つき） */
const TARGET: Rows = [
  "....kkkkk....",
  "..kkwwwwwkk..",
  ".kkwwrrrwwkk.",
  ".kwrrrwrrrwk.",
  "kwwrwwwwwrwwk",
  "kwrrwrrrwrrwk",
  "kwrwwrrrwwrwk",
  "kwrrwrrrwrrwk",
  "kwwrwwwwwrwwk",
  ".kwrrrwrrrwk.",
  ".kkwwrrrwwkk.",
  "..kkwwwwwkk..",
  "....kkkkk....",
  ".....kTk.....",
  ".....kTk.....",
  "....kTTTk....",
  "...kTk.kTk...",
  "..kTk...kTk..",
  ".kkk.....kkk.",
];
/** 紙をまるめた玉 */
const BALL: Rows = [".kk.", "kwlk", "kllk", ".kk."];
/** コスモス（花びら＝c。ピンクにする） */
const FLOWER: Rows = ["...c...", ".c.c.c.", "..ccc..", "cccyccc", "..ccc..", ".c.c.c.", "...c...", "...G...", "...GG..", "..GG...", "...G...", "...G..."];
/** しおり（赤いひもと、コスモスの押し花） */
const BOOKMARK: Rows = [
  "...rrr...",
  "..r...r..",
  "...r.r...",
  ".kkkrkkk.",
  ".kwwwwwk.",
  ".kwwcwwk.",
  ".kwcycwk.",
  ".kwwcwwk.",
  ".kwwGwwk.",
  ".kwGwwwk.",
  ".kwwGwwk.",
  ".kwwGwwk.",
  ".kwwwwwk.",
  ".kkkkkkk.",
];
/** 茶屋のやかん（目と口がある。しゃべる） */
const KETTLE: Rows = [
  "....kkkkkkkk......",
  "...k........k.....",
  "...k..kkkk..k.....",
  "...k.kmmmmk.k.....",
  "..kkkkkkkkkkkk....",
  ".kllllllllllllk.kk",
  "kllllkllllkllllkmk",
  "kllllkllllkllllmk.",
  "kllllllllllllllk..",
  "klllllkllklllllk..",
  "kmlllllkklllllmk..",
  ".kmmmmmmmmmmmmk...",
  "..kkkkkkkkkkkk....",
];
/** 金平糖（星の形のつぶ。ピンク＝c・黄・水色） */
const KONPEITO: Rows = [".c...y.", "ccc.yyy", ".c.s.y.", "...sss.", "....s.."];
/** 湯気・においの線（色は c。外は白・部屋は灰） */
const STEAM: Rows = ["..c..c", ".c..c.", ".c..c.", "..c..c", "..c..c", ".c..c."];
/** 焼きそばの鉄板（目と口がある。しゃべる。上に焼きそば） */
const TEPPAN: Rows = [
  "....TOgOTO......OTOrOT....",
  "..OTOTOTgOTO..TOTOTOTrTO..",
  "kkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kmmmmmmmmmmmmmmmmmmmmmmmmk",
  "kdddddwwdddddddddwwddddddk",
  "kdddddwkdddddddddwkddddddk",
  "kdddddddddlddddldddddddddk",
  "kddddddddddllllddddddddddk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkk",
  ".kk....................kk.",
  ".kk....................kk.",
];
/** 屋台のテント（しまの色は c。焼きそば＝赤・マルシェ＝緑） */
const TENT: Rows = [
  "......kkkkkkkkkkkkkk......",
  "....kkcccwwwcccwwwcckk....",
  "..kkwwcccwwwcccwwwcccwkk..",
  "kkcwwwcccwwwcccwwwcccwwwkk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kcccwwwcccwwwcccwwwcccwwwk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkk",
  ".kTk..................kTk.",
  ".kTk..................kTk.",
  ".kTk..................kTk.",
  ".kTk..................kTk.",
  "kkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kttttttttttttttttttttttttk",
  "kTTTTTTTTTTTTTTTTTTTTTTTTk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkk",
];
/* v0.41.0：マルシェの品は、サイトに載っているもの（お米 2 kg・羊毛たわし）だけを描く（にんじん・キャベツ・たまごをやめた） */
/** お米のふくろ（小） */
const RICEBAG: Rows = ["..kkk..", "..kwk..", ".kwwwk.", "kwwwwwk", "kwgggwk", "kwgwgwk", "kwwwwwk", ".kkkkk."];
/** 羊毛たわし（まるい毛糸の玉。紫と黄） */
const TAWASHI_P: Rows = ["..k..", ".kkk.", "kpwpk", "kpppk", ".kkk."];
const TAWASHI_Y: Rows = ["..k..", ".kkk.", "kywyk", "kyyyk", ".kkk."];
/** たねのふくろ */
const SEEDS: Rows = ["kkkkkkk", "kyyyyyk", "kyygyyk", "kygGgyk", "kyyGyyk", "kyyyyyk", "kkkkkkk"];
/** 芽（土から 2 まいの葉っぱ） */
const SPROUT: Rows = ["kk.....kk", "kgk...kgk", "kggk.kggk", ".kggkggk.", "..kkGkk..", "....G....", ".kkkkkkk.", "kTTTTTTTk"];
/** ステージのマイク（スタンドつき） */
const MIC: Rows = [
  "..kkk..",
  ".kmlmk.",
  ".klmlk.",
  ".kmlmk.",
  "..kkk..",
  "..kdk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  "..kmk..",
  ".kkkkk.",
  "kmmmmmk",
  "kkkkkkk",
];
/** 音楽室のピアノ（たてがた。上に楽ふ） */
const PIANO: Rows = [
  "kkkkkkkkkkkkkkkkkkkkkkkk",
  "kTTTTTTTTTTTTTTTTTTTTTTk",
  "kTtttttttkkkkkktttttttTk",
  "kTtttttttkwlwlktttttttTk",
  "kTtttttttkwwwwktttttttTk",
  "kTTTTTTTTTTTTTTTTTTTTTTk",
  "kkkkkkkkkkkkkkkkkkkkkkkk",
  "kwkwkwwkwkwkwwkwkwwkwkwk",
  "kwkwkwwkwkwkwwkwkwwkwkwk",
  "kwwwwwwwwwwwwwwwwwwwwwwk",
  "kkkkkkkkkkkkkkkkkkkkkkkk",
  "kTTTTTTTTTTTTTTTTTTTTTTk",
  ".kTk................kTk.",
  ".kTk................kTk.",
  ".kTk................kTk.",
  "kkkkk..............kkkkk",
];
/** 藤棚（たれさがる花の房＝c。花のない季節は透明に、絵の中では紫に） */
const FUJI: Rows = [
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kttttttttttttttttttttttttttttttttttttttttttk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
  "..kTk.g.gg.gg.gg.gg.gg.gg.gg.gg.gg.gg..kTk..",
  "..kTk..GcccG.ccc..ccc..ccc.GcccG.ccc...kTk..",
  "..kTk...ccc..ccc..ccc..ccc..ccc..ccc...kTk..",
  "..kTk...ccc..ccc..ccc..ccc..ccc..ccc...kTk..",
  "..kTk...ccc..ccc..cc...ccc..ccc..ccc...kTk..",
  "..kTk....cc..ccc...cc..ccc...cc..ccc...kTk..",
  "..kTk...cc...ccc...c...ccc..cc...ccc...kTk..",
  "..kTk....c....cc.......ccc...c....cc...kTk..",
  "..kTk........cc........cc........cc....kTk..",
  "..kTk.........c.........cc........c....kTk..",
  "..kTk...................c..............kTk..",
  "..kTk..................................kTk..",
  "..kTk..................................kTk..",
  "..kTk..................................kTk..",
  "..kTk..................................kTk..",
  "..kTk..................................kTk..",
  "..kTk..................................kTk..",
  "..kTk..................................kTk..",
  ".kkkkk................................kkkkk.",
];
/** ファイヤーサークル（まるい広場の、石の輪） */
const RING: Rows = [
  "..........kkkkkkkkkkkkkk..........",
  ".....kkkkmmlmmmlmmmlmmmlmkkkk.....",
  "...kkmlmmmlkk........kkmmmlmmkk...",
  ".kkmmlmmk................kmmmlmkk.",
  "kkmmlmk....................klmmmkk",
  "kkmlmmk....................kmmmlkk",
  "kklmmmk....................kmmlmkk",
  ".kkmmlmmk................kmmmlmkk.",
  "...kkmmmlmmkk........kkmlmmmlkk...",
  ".....kkkkmmlmmmlmmmlmmmlmkkkk.....",
  "..........kkkkkkkkkkkkkk..........",
];
/** バス停（まるい標識と時刻表） */
const BUSSTOP: Rows = [
  "..kkkkk..",
  ".krrrrrk.",
  "krrwwwrrk",
  "krwwwwwrk",
  "krrwwwrrk",
  ".krrrrrk.",
  "..kkkkk..",
  "...kmk...",
  "..kkkkk..",
  "..kwwwk..",
  "..kwlwk..",
  "..kwlwk..",
  "..kwwwk..",
  "..kkkkk..",
  "...kmk...",
  "...kmk...",
  "...kmk...",
  "...kmk...",
  "...kmk...",
  "..kkkkk..",
  ".kmmmmmk.",
  ".kkkkkkk.",
];
/** 紙ひこうき（右へとぶ） */
const PLANE: Rows = [
  "kkk............",
  "kwwkkk.........",
  ".kwwwwkkk......",
  ".kwwwwwwwkkk...",
  "..kllllwwwwwkkk",
  "..kllllkkkkkk..",
  "...kllk........",
  "....kk.........",
];
const CLOUD: Rows = [".....wwww.......", "...wwwwwwww.ww..", "..wwwwwwwwwwwww.", "wwwwwwwwwwwwwwww", ".llllllllllllll."];
const TREE: Rows = ["...kkkkk...", ".kkgggggkk.", "kggggGgggGk", "kgGgggggggk", "kggggggGggk", ".kkgggggkk.", "...kkTkk...", "....kTk....", "....kTk....", "...kkkkk..."];
const TABLE: Rows = ["kkkkkkkkkkkkkkkkkkkk", "kttttttttttttttttttk", "kkkkkkkkkkkkkkkkkkkk", ".kTk............kTk.", ".kTk............kTk.", ".kTk............kTk.", ".kkk............kkk."];
const CHAIR: Rows = ["kkk.........", "kTk.........", "kTk.........", "kTk.........", "kTk.........", "kTkkkkkkkkkk", "kttttttttttk", "kkkkkkkkkkkk", "kTk......kTk", "kTk......kTk", "kkk......kkk"];
/** 展示の台 */
const STAND_BOX: Rows = ["kkkkkkkkkkkk", "kwwwwwwwwwwk", "kkkkkkkkkkkk", ".kwwwwwwwwk.", ".kwwwwwwwwk.", ".kwwwwwwwwk.", ".kllllllllk.", ".kkkkkkkkkk."];
const WINDOW: Rows = [
  "kkkkkkkkkkkkk",
  "ksssssksssssk",
  "kswsssksssssk",
  "ksswssksssssk",
  "ksssssksssssk",
  "kkkkkkkkkkkkk",
  "ksssssksssssk",
  "ksssssksssssk",
  "ksssssksssssk",
  "kkkkkkkkkkkkk",
];
/** 色の光（ひみつのページ。色は c） */
const ORB: Rows = ["..kkk..", ".kwcck.", "kwcccck", "kccccck", "kccccck", ".kccck.", "..kkk.."];
const ZZZ: Rows = ["kkkk", "..k.", ".k..", "kkkk"];
/** 展示の絵（額に入った、空と丘の絵） */
const PICTURE: Rows = [
  "kkkkkkkkkkkk",
  "kttttttttttk",
  "ktssssssyytk",
  "ktssssssyytk",
  "ktsssssssstk",
  "ktsssgggsstk",
  "ktsgggggggtk",
  "ktggggggggtk",
  "kttttttttttk",
  "kkkkkkkkkkkk",
];
/** イーゼルと、藤の花の絵 */
const EASEL: Rows = [
  "......kk......",
  ".kkkkkkkkkkkk.",
  ".kTTTTTTTTTTk.",
  ".kwpwwpwwpwwk.",
  ".kwppwppwppwk.",
  ".kwpwwpwwpwwk.",
  ".kwwwwpwwwwwk.",
  ".kwwwwwwwwwwk.",
  ".kggggggggggk.",
  ".kkkkkkkkkkkk.",
  "...kTk..kTk...",
  "...kTk..kTk...",
  "..kTk....kTk..",
  "..kTk....kTk..",
  ".kTk......kTk.",
  ".kkk......kkk.",
];
/** お日さま（見開きだけに見える高さに置く） */
const SUN: Rows = [
  ".....y.....",
  ".y.......y.",
  "....kkk....",
  "...kyyyk...",
  "..kyyyyyk..",
  "y.kyyyyok.y",
  "..kyyyook..",
  "...koook...",
  "....kkk....",
  ".y.......y.",
  ".....y.....",
];
/** かべの時計（見開きだけに見える高さに置く） */
const CLOCK: Rows = ["..kkkkk..", ".kwwwwwk.", "kwwwkwwwk", "kwwwkwwwk", "kwwwkkkwk", "kwwwwwwwk", "kwwwwwwwk", ".kwwwwwk.", "..kkkkk.."];

/** ほかで使えるように（確かめの道具など） */
export const ART = { GATE, DESK, SCHOOL, TARGET, BALL, FLOWER, BOOKMARK, KETTLE, KONPEITO, STEAM, TEPPAN, TENT, RICEBAG, TAWASHI_P, TAWASHI_Y, SEEDS, SPROUT, MIC, PIANO, FUJI, RING, BUSSTOP, PLANE, CLOUD, TREE, TABLE, CHAIR, STAND_BOX, WINDOW, ORB, ZZZ, PICTURE, EASEL, SUN, CLOCK } as const;

/* ───── 場面 ───── */

export type Art = Rows | SpriteName;
/** 動き（動きを減らす設定では止める）：float ふわふわ・twinkle きらきら・steam 立ちのぼる */
export type Fx = "float" | "twinkle" | "steam";
/** 絵 1 つ。x は絵のまん中、y は下からの高さ（マス）。c は c の色。front は、しろより手前 */
export type Prop = { a: Art; x: number; y: number; c?: string; flip?: boolean; fx?: Fx; front?: boolean };
/** 地：外・部屋・ステージ（暗い／ライトがつく）・白いページ・おわり（その色） */
export type Bg = "out" | "room" | "stage" | "spot" | "white" | "end";
export type Scene = { bg: Bg; props: readonly Prop[]; shiro: { x: number; y: number; pose?: Pose; flip?: boolean } };

const PINK = "#ee82b4";
const PURPLE = "#8e7cf0";
/** ひみつのページの 8 色の光（にじのアーチ） */
const ARCH: Prop[] = [
  [19, 26],
  [26, 37],
  [38, 45],
  [52, 49],
  [68, 49],
  [82, 45],
  [94, 37],
  [101, 26],
].map(([x, y], i) => ({ a: ORB, x, y, c: ENDS[i].color, fx: "twinkle" as const }));

/* ───── ページ ───── */

export type PageId =
  | "start"
  | "uketsuke"
  | "kaidan"
  | "soto"
  | "shokudo"
  | "chaya"
  | "lobby"
  | "tenji"
  | "yatai"
  | "hiroba"
  | "yasumi"
  | "mato"
  | "oshibana"
  | "stage"
  | "piano"
  | "fuji"
  | "teppan"
  | "hatake"
  | "bus"
  | "himitsu"
  | "e-red"
  | "e-orange"
  | "e-yellow"
  | "e-green"
  | "e-sky"
  | "e-blue"
  | "e-purple"
  | "e-pink"
  | "e-white";
export type Choice = { label: string; to: PageId };
export type Page = {
  /** 場所の名前（文の上の札） */
  place: string;
  scene: Scene;
  /** 文（1〜3 行） */
  text: readonly string[];
  /** えらぶ道（2〜3 こ。おわりのページは無し） */
  choices: readonly Choice[];
  /** おわりのページ：どの色か・しめのひとこと */
  end?: EndId;
  msg?: string;
  /** さいしょのページだけ：8 つのおわりを全部見た人にあらわれる道 */
  secret?: Choice;
};

export const PAGES: Record<PageId, Page> = {
  start: {
    place: "正門",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 100, y: 64 },
        { a: CLOUD, x: 22, y: 44 },
        { a: CLOUD, x: 98, y: 49 },
        { a: TREE, x: 12, y: 7 },
        { a: TREE, x: 108, y: 7 },
        { a: GATE, x: 60, y: 7 },
      ],
      shiro: { x: 58, y: 6 },
    },
    text: ["万博が おわった、つぎの日。", "白い紙の子「しろ」が、しずかな 会場に やってきた。", "「ぼくの バンダナは、まっしろ。ぼくの 夢中は、何色かな？」"],
    choices: [
      { label: "受付に よってみる", to: "uketsuke" },
      { label: "知育館に 入ってみる", to: "kaidan" },
      { label: "外を 歩いてみる", to: "soto" },
    ],
    secret: { label: "白い ページを めくる", to: "himitsu" },
  },

  uketsuke: {
    place: "受付",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 22, y: 64 },
        { a: CLOUD, x: 94, y: 46 },
        { a: TREE, x: 12, y: 7 },
        { a: DESK, x: 50, y: 7 },
        { a: "sparkle", x: 50, y: 19, fx: "twinkle" },
      ],
      shiro: { x: 82, y: 6, flip: true },
    },
    text: ["受付の つくえに、会場の 地図が 1 まい。", "地図の あちこちが、ぽつぽつ 光っている。", "「きのうの 夢中の、かけらかな？」"],
    choices: [
      { label: "赤く 光る 大食堂へ", to: "shokudo" },
      { label: "あったかそうな 茶屋へ", to: "chaya" },
    ],
  },

  kaidan: {
    place: "知育館",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 20, y: 64 },
        { a: CLOUD, x: 98, y: 47 },
        { a: TREE, x: 106, y: 7 },
        { a: SCHOOL, x: 44, y: 7 },
        { a: "sparkle", x: 30, y: 30, fx: "twinkle" },
        { a: "sparkle", x: 60, y: 34, fx: "twinkle" },
      ],
      shiro: { x: 80, y: 6, flip: true },
    },
    text: ["知育館の 中は、しーんと しずか。", "上の 階から、ぱちぱち……と 拍手の 音が きこえた 気がした。"],
    choices: [
      { label: "2 階の ロビーへ", to: "lobby" },
      { label: "3 階の 展示へ", to: "tenji" },
    ],
  },

  soto: {
    place: "外の 道",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 62, y: 64 },
        { a: CLOUD, x: 26, y: 45 },
        { a: CLOUD, x: 100, y: 38 },
        { a: RING, x: 28, y: 2 },
        { a: TREE, x: 108, y: 7 },
        { a: TENT, x: 90, y: 7, c: "#e2453c" },
        { a: STEAM, x: 84, y: 24, c: "#ffffff", fx: "steam" },
      ],
      shiro: { x: 58, y: 6 },
    },
    text: ["外は いい天気。風が ひゅうと ふいた。", "あっちから、ソースの いい におい。こっちには、まるい 広場。"],
    choices: [
      { label: "いい においの ほうへ", to: "yatai" },
      { label: "まるい 広場へ", to: "hiroba" },
    ],
  },

  shokudo: {
    place: "大食堂",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 60, y: 62 },
        { a: WINDOW, x: 24, y: 28 },
        { a: WINDOW, x: 96, y: 28 },
        { a: TABLE, x: 30, y: 6 },
        { a: FLOWER, x: 25, y: 13, c: PINK },
        { a: TARGET, x: 98, y: 6 },
      ],
      shiro: { x: 62, y: 5 },
    },
    text: ["大食堂には、まとあての まとと、押し花の つくえ。", "きのうは ここで、たくさんの 人が あそんでいた。"],
    choices: [
      { label: "まとあてを してみる", to: "mato" },
      { label: "押し花を 見てみる", to: "oshibana" },
      { label: "いすで ひとやすみ", to: "yasumi" },
    ],
  },

  chaya: {
    place: "小食堂の 茶屋",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 66, y: 62 },
        { a: WINDOW, x: 98, y: 28 },
        { a: TABLE, x: 42, y: 6 },
        { a: KETTLE, x: 37, y: 13 },
        { a: KONPEITO, x: 49, y: 13, c: PINK },
        { a: STEAM, x: 46, y: 22, c: "#9aa3ba", fx: "steam" },
      ],
      shiro: { x: 80, y: 5, flip: true },
    },
    text: ["茶屋の やかんが「きのうは ありがとう」と しゃべった。", "「団子は もう ないけど、金平糖なら 1 つぶ あるよ」", "「お茶の 葉も、お米も、だれかが 育てたものさ」"],
    choices: [
      { label: "金平糖を ぽりっ。外へ かけだす", to: "hiroba" },
      { label: "マルシェを 見に いく", to: "hatake" },
    ],
  },

  lobby: {
    place: "知育館 2 階・ロビー",
    scene: {
      bg: "stage",
      props: [
        { a: MIC, x: 54, y: 9 },
        { a: "note", x: 20, y: 38, fx: "float" },
        { a: "note", x: 32, y: 46, fx: "float" },
      ],
      shiro: { x: 84, y: 7, flip: true },
    },
    text: ["ロビーの ステージに、マイクが 1 本。", "どこからか、ピアノの 音も きこえてくる。"],
    choices: [
      { label: "マイクの 前に 立つ", to: "stage" },
      { label: "ピアノの 音を さがす", to: "piano" },
    ],
  },

  tenji: {
    place: "知育館 3 階",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 60, y: 62 },
        { a: STAND_BOX, x: 18, y: 6 },
        { a: "cube", x: 18, y: 14 },
        { a: STAND_BOX, x: 46, y: 6 },
        { a: PICTURE, x: 46, y: 14 },
        { a: STAND_BOX, x: 74, y: 6 },
        { a: "guitar", x: 74, y: 14 },
        { a: "sparkle", x: 32, y: 34, fx: "twinkle" },
        { a: "sparkle", x: 62, y: 40, fx: "twinkle" },
      ],
      shiro: { x: 102, y: 5, flip: true },
    },
    text: ["3 階には きのう、ひとりひとりの 夢中が ならんでいた。", "どれも ちがって、どれも すてき。", "「ぼくも、なにか やってみたいな」"],
    choices: [
      { label: "外の 藤棚へ 行ってみる", to: "fuji" },
      { label: "2 階の ステージへ", to: "lobby" },
    ],
  },

  yatai: {
    place: "焼きそばと マルシェ",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 100, y: 64 },
        { a: CLOUD, x: 60, y: 46 },
        { a: TENT, x: 29, y: 7, c: "#e2453c" },
        { a: TENT, x: 91, y: 7, c: "#5fbe85" },
        { a: STEAM, x: 29, y: 25, c: "#ffffff", fx: "steam" },
      ],
      shiro: { x: 60, y: 5 },
    },
    text: ["焼きそばの 鉄板と、マルシェの テント。", "ソースの においが、ほんのり のこっている。"],
    choices: [
      { label: "鉄板に 近づく", to: "teppan" },
      { label: "テントを のぞく", to: "hatake" },
    ],
  },

  hiroba: {
    place: "ファイヤーサークル",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 40, y: 64 },
        { a: CLOUD, x: 92, y: 45 },
        { a: CLOUD, x: 20, y: 50 },
        { a: TREE, x: 108, y: 7 },
        { a: TREE, x: 12, y: 7 },
        { a: RING, x: 56, y: 2 },
      ],
      shiro: { x: 56, y: 5 },
    },
    text: ["まるい 広場の まわりで、きのうは みんなが ひとやすみ していた。", "風が、しろの バンダナを ひらひら ゆらす。"],
    choices: [
      { label: "藤棚の ほうへ", to: "fuji" },
      { label: "バス停の ほうへ", to: "bus" },
    ],
  },

  yasumi: {
    place: "大食堂",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 64, y: 62 },
        { a: WINDOW, x: 88, y: 28 },
        { a: PLANE, x: 100, y: 42, fx: "float" },
        { a: CHAIR, x: 40, y: 6 },
        { a: ZZZ, x: 54, y: 30, fx: "float" },
        { a: ZZZ, x: 59, y: 36, fx: "float" },
      ],
      shiro: { x: 40, y: 11, pose: "sit" },
    },
    text: ["いすに すわって、うと うと……。", "目を あけると、紙ひこうきが 1 つ、まどの 外へ とんでいった。", "どこからか、ピアノの 音も。"],
    choices: [
      { label: "紙ひこうきを おいかける", to: "bus" },
      { label: "ピアノの 音の ほうへ", to: "piano" },
    ],
  },

  mato: {
    place: "大食堂・まとあて",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 60, y: 62 },
        { a: WINDOW, x: 22, y: 28 },
        { a: TARGET, x: 96, y: 6 },
        { a: BALL, x: 60, y: 5 },
        { a: BALL, x: 66, y: 5 },
      ],
      shiro: { x: 40, y: 5 },
    },
    text: ["まとあての まとが、ぽつんと 立っている。", "しろは、紙を まるめて 玉を つくった。"],
    choices: [
      { label: "まん中を ねらって なげる", to: "e-red" },
      { label: "紙ひこうきを おって とばす", to: "e-sky" },
    ],
  },

  oshibana: {
    place: "大食堂・押し花",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 40, y: 62 },
        { a: WINDOW, x: 96, y: 28 },
        { a: TABLE, x: 62, y: 6 },
        { a: FLOWER, x: 56, y: 13, c: PINK },
        { a: BOOKMARK, x: 68, y: 13 },
      ],
      shiro: { x: 28, y: 5 },
    },
    text: ["押し花の つくえに、コスモスが 1 りん。", "そばには、白い しおりが 1 まい。"],
    choices: [
      { label: "しおりを つくる", to: "e-pink" },
      { label: "藤棚で、花の 絵を かく", to: "e-purple" },
    ],
  },

  stage: {
    place: "知育館 2 階・ステージ",
    scene: {
      bg: "spot",
      props: [
        { a: MIC, x: 50, y: 9 },
        { a: "sparkle", x: 26, y: 36, fx: "twinkle" },
        { a: "sparkle", x: 98, y: 42, fx: "twinkle" },
      ],
      shiro: { x: 66, y: 7, flip: true },
    },
    text: ["マイクの 前に 立つと、パッ！と ライトが ついた。", "どこからか、きのうの 拍手が きこえた 気がした。"],
    choices: [
      { label: "思いきって うたう", to: "e-yellow" },
      { label: "ピアノを ひきに 音楽室へ", to: "e-blue" },
    ],
  },

  piano: {
    place: "クラフトセンター・音楽室",
    scene: {
      bg: "room",
      props: [
        { a: CLOCK, x: 76, y: 62 },
        { a: WINDOW, x: 104, y: 28 },
        { a: PIANO, x: 42, y: 6 },
        { a: "note", x: 70, y: 34, fx: "float" },
        { a: "note", x: 80, y: 44, fx: "float" },
      ],
      shiro: { x: 84, y: 5, flip: true },
    },
    text: ["音楽室の ピアノの ふたが、ひとりでに あいた。", "「ポーン」。けんばんが、しろを よんでいる。"],
    choices: [
      { label: "けんばんを おしてみる", to: "e-blue" },
      { label: "この 音で、ステージで うたう", to: "e-yellow" },
    ],
  },

  fuji: {
    place: "藤棚",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 24, y: 64 },
        { a: CLOUD, x: 104, y: 48 },
        { a: TREE, x: 12, y: 7 },
        { a: FUJI, x: 60, y: 6, c: "transparent" },
      ],
      shiro: { x: 60, y: 5 },
    },
    text: ["藤棚の 下は、しーんと しずか。", "春に なると、ここに 紫の 花が さくんだって。"],
    choices: [
      { label: "その 花を、絵に かいてみる", to: "e-purple" },
      { label: "押し花の つくえへ 行く", to: "e-pink" },
    ],
  },

  teppan: {
    place: "焼きそばの 鉄板",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 96, y: 64 },
        { a: CLOUD, x: 24, y: 46 },
        { a: TREE, x: 108, y: 7 },
        { a: TEPPAN, x: 46, y: 7 },
        { a: STEAM, x: 38, y: 20, c: "#ffffff", fx: "steam" },
        { a: STEAM, x: 54, y: 21, c: "#ffffff", fx: "steam" },
      ],
      shiro: { x: 86, y: 6, flip: true },
    },
    text: ["鉄板が「じゅう！」と あいさつした。", "「きのうは いっぱい 焼いたなあ。きみも 焼いてみるかい？」"],
    choices: [
      { label: "ヘラを にぎる", to: "e-orange" },
      { label: "マルシェの テントへ 行ってみる", to: "e-green" },
    ],
  },

  hatake: {
    place: "エンカレマルシェ",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 24, y: 64 },
        { a: CLOUD, x: 96, y: 48 },
        { a: TENT, x: 44, y: 7, c: "#5fbe85" },
        { a: RICEBAG, x: 35, y: 11 },
        { a: TAWASHI_P, x: 45, y: 11 },
        { a: TAWASHI_Y, x: 52, y: 11 },
        { a: SEEDS, x: 76, y: 5 },
      ],
      shiro: { x: 96, y: 6, flip: true },
    },
    text: ["マルシェの テントには きのう、お米や 羊毛の たわしが ならんでいた。", "テントの すみに、たねの ふくろが 1 つ。"],
    choices: [
      { label: "たねを まいてみる", to: "e-green" },
      { label: "おなかが ぐう。鉄板へ", to: "e-orange" },
    ],
  },

  bus: {
    place: "バス停",
    scene: {
      bg: "out",
      props: [
        { a: SUN, x: 64, y: 64 },
        { a: CLOUD, x: 30, y: 46 },
        { a: CLOUD, x: 98, y: 50 },
        { a: TREE, x: 12, y: 7 },
        { a: BUSSTOP, x: 36, y: 7 },
        { a: PLANE, x: 66, y: 5 },
      ],
      shiro: { x: 90, y: 6, flip: true },
    },
    text: ["バス停で、しろは ひとやすみ。", "「バスに のったら、どこまで 行けるかな」", "足もとに、紙ひこうきが 1 つ。"],
    choices: [
      { label: "紙ひこうきを とばす", to: "e-sky" },
      { label: "においに つられて、鉄板へ", to: "e-orange" },
    ],
  },

  himitsu: {
    place: "白い ページ",
    scene: { bg: "white", props: ARCH, shiro: { x: 60, y: 8 } },
    text: ["ページを めくると、会場が まっしろに なっていた。", "8 つの 色が あつまって、しろに 聞いた。「どの 色に する？」"],
    choices: [
      { label: "「ぜんぶの 色が すき！」", to: "e-white" },
      { label: "「白の ままで いいや」", to: "e-white" },
    ],
  },

  /* ───── おわり ───── */

  "e-red": {
    place: "大食堂・まとあて",
    scene: {
      bg: "end",
      props: [
        { a: TARGET, x: 86, y: 8 },
        { a: BALL, x: 86, y: 19, front: true },
        { a: "sparkle", x: 66, y: 40, fx: "twinkle" },
        { a: "sparkle", x: 106, y: 32, fx: "twinkle" },
      ],
      shiro: { x: 40, y: 6, pose: "yay" },
    },
    text: ["1 回目、はずれ。2 回目、おしい！ 3 回目……まん中に あたった！", "うれしくて、バンダナが まっ赤に そまった。"],
    choices: [],
    end: "red",
    msg: "はずれても、もう一回。ねらう 夢中の色。",
  },
  "e-orange": {
    place: "焼きそばの 鉄板",
    scene: {
      bg: "end",
      props: [
        { a: TEPPAN, x: 80, y: 7 },
        { a: STEAM, x: 72, y: 20, c: "#ffffff", fx: "steam" },
        { a: STEAM, x: 88, y: 21, c: "#ffffff", fx: "steam" },
        { a: "sparkle", x: 56, y: 44, fx: "twinkle" },
      ],
      shiro: { x: 36, y: 6, pose: "yay" },
    },
    text: ["鉄板の 上で、じゅう じゅう、くる くる。", "焼きたての においに、バンダナが あったかい オレンジに そまった。"],
    choices: [],
    end: "orange",
    msg: "おいしいは、みんなを えがおに する。つくる 夢中の色。",
  },
  "e-yellow": {
    place: "知育館 2 階・ステージ",
    scene: {
      bg: "end",
      props: [
        { a: MIC, x: 44, y: 8 },
        { a: "note", x: 90, y: 32, fx: "float" },
        { a: "sparkle", x: 26, y: 40, fx: "twinkle" },
        { a: "sparkle", x: 102, y: 44, fx: "twinkle" },
      ],
      shiro: { x: 66, y: 6, pose: "yay" },
    },
    text: ["ステージの まん中で、しろは 大きな 声で うたった。", "ライトの 光で、バンダナが まぶしい 黄色に そまった。"],
    choices: [],
    end: "yellow",
    msg: "ドキドキしても、一歩 前へ。ひかりの中の 夢中の色。",
  },
  "e-green": {
    place: "エンカレマルシェ",
    scene: {
      bg: "end",
      props: [
        { a: SPROUT, x: 82, y: 5 },
        { a: SEEDS, x: 100, y: 5 },
        { a: "sparkle", x: 88, y: 26, fx: "twinkle" },
        { a: "sparkle", x: 62, y: 42, fx: "twinkle" },
      ],
      shiro: { x: 40, y: 6, pose: "yay" },
    },
    text: ["マルシェの テントで 見つけた たねを、そっと 土に まいた。", "まいにち 水を あげよう。バンダナが、わかばの 緑に そまった。"],
    choices: [],
    end: "green",
    msg: "小さな たねも、いつか 大きく。そだてる 夢中の色。",
  },
  "e-sky": {
    place: "空",
    scene: {
      bg: "end",
      props: [
        { a: CLOUD, x: 24, y: 46 },
        { a: CLOUD, x: 100, y: 22 },
        { a: PLANE, x: 86, y: 40, fx: "float" },
        { a: "sparkle", x: 62, y: 30, fx: "twinkle" },
      ],
      shiro: { x: 40, y: 6, pose: "yay" },
    },
    text: ["紙ひこうきは、風に のって、空の むこうへ すーい。", "見あげた しろの バンダナが、空の 水色に そまった。"],
    choices: [],
    end: "sky",
    msg: "知らない 場所へ、行ってみよう。旅する 夢中の色。",
  },
  "e-blue": {
    place: "クラフトセンター・音楽室",
    scene: {
      bg: "end",
      props: [
        { a: PIANO, x: 82, y: 6 },
        { a: "note", x: 58, y: 38, fx: "float" },
        { a: "note", x: 106, y: 40, fx: "float" },
        { a: "sparkle", x: 20, y: 44, fx: "twinkle" },
      ],
      shiro: { x: 34, y: 6, pose: "yay" },
    },
    text: ["けんばんを 1 つずつ おすと、ドレミファソラシド！", "音が かさなって、バンダナが 夜空みたいな 青に そまった。"],
    choices: [],
    end: "blue",
    msg: "1 つの 音から、うたが 生まれる。音楽の 夢中の色。",
  },
  "e-purple": {
    place: "藤棚",
    scene: {
      bg: "end",
      props: [
        { a: FUJI, x: 60, y: 6, c: PURPLE },
        { a: EASEL, x: 96, y: 6 },
        { a: "sparkle", x: 14, y: 42, fx: "twinkle" },
        { a: "sparkle", x: 106, y: 44, fx: "twinkle" },
      ],
      shiro: { x: 58, y: 5, pose: "yay" },
    },
    text: ["藤棚の 下で、しろは 絵を かいた。春に さく、紫の 花の 絵。", "かいているうちに、バンダナまで 紫に そまった。"],
    choices: [],
    end: "purple",
    msg: "見えない ものも、絵に すれば 見える。えがく 夢中の色。",
  },
  "e-pink": {
    place: "大食堂・押し花",
    scene: {
      bg: "end",
      props: [
        { a: BOOKMARK, x: 84, y: 16, fx: "float" },
        { a: FLOWER, x: 100, y: 5, c: PINK },
        { a: FLOWER, x: 108, y: 5, c: PINK },
        { a: "sparkle", x: 64, y: 42, fx: "twinkle" },
      ],
      shiro: { x: 40, y: 6, pose: "yay" },
    },
    text: ["押し花の つくえで、コスモスを 白い しおりに そっと はさんだ。", "花の 色が うつって、バンダナが やさしい ピンクに そまった。"],
    choices: [],
    end: "pink",
    msg: "すきな ものを、大切に とっておく。花の 夢中の色。",
  },
  "e-white": {
    place: "白い ページ",
    scene: { bg: "end", props: ARCH, shiro: { x: 60, y: 8, pose: "yay" } },
    text: ["8 つの 色が 光に なって、しろの バンダナに ふわりと かさなった。", "にじの 色を ぜんぶ あわせると、白い 光に なるんだって。", "バンダナは、まっしろの まま。"],
    choices: [],
    end: "white",
    msg: "白は、これから 何色にでも なれる色。同じ白から、それぞれの色へ。",
  },
};
