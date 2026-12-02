"use client";

/*
 * しろ（おきがえ後の姿）と、しろの服の一覧・記録。v0.43.0（2026-12-02 ユーザー「13 周目も足す」）。おきがえの画面は secret-closet.tsx。
 * - DressedShiro：いま着ているものを重ねた しろ。ページのどこでも、好きな大きさで使える。
 *   サーバーで描くときと、画面が動き出す前は、ふつうの しろ（<Sprite name="shiro"> と同じ絵）
 *   size は、しろの体（18 × 18 マス）の大きさ。<Sprite name="shiro" size> と入れかえても、体の大きさと場所は変わらない。
 *   ぼうし・てもち・せなかは、わくの外へはみ出す（はみ出すと困る所では fit。全部がわくに入る大きさにする）
 * - 服はドット絵（1 文字 1 マス）。場所は、しろの絵の左上から数えたマス（マイナスは、上・左へはみ出す）。
 *   back は しろのうしろ、front は しろの手前に重ねる。c は えらんだ色（8 色）、C は そのかげの色
 * - 記録（その端末の localStorage の muchu-closet）：{ v: 1, own: [買った服], wear: { 所: 服 }, tint: { 服: 色 0〜7 } }。
 *   ねだん 0 の服は、はじめから もっている（own には入れない）。読むときに、知らない服・もっていない服・ちがう所の服は捨てる
 */
import { useSyncExternalStore } from "react";
import { SPRITES } from "@/components/pixel/sprites";

type Rows = readonly string[];

/** 白いバンダナの 8 色と、そのかげの色（C） */
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
export const DYE_NAMES = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;
const SHADES = ["#a82a24", "#c76a12", "#c99b14", "#2f8f57", "#45a5d6", "#25398a", "#5f4ed0", "#c4568f"] as const;
/** ドット絵の色（sprites.tsx の PAL と同じ文字。h（ピンク）だけ足した） */
const PAL: Record<string, string> = {
  k: "#1f2547", w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12",
  r: "#e2453c", y: "#f7d03a", b: "#3b5cc4", B: "#25398a", t: "#c99a52", T: "#8a5a22", p: "#8e7cf0", s: "#7fd0f5", h: "#ee82b4",
};

/* ───── 服の一覧 ───── */

export type SlotId = "hat" | "face" | "neck" | "hand" | "back";
export const SLOTS: readonly { id: SlotId; name: string; icon: string }[] = [
  { id: "hat", name: "ぼうし", icon: "straw" },
  { id: "face", name: "かお", icon: "glasses" },
  { id: "neck", name: "くび", icon: "bow" },
  { id: "hand", name: "てもち", icon: "flower" },
  { id: "back", name: "せなか", icon: "pack" },
];

/** 絵と、その左上の場所（しろの絵の左上から数えたマス） */
type Part = readonly [x: number, y: number, rows: Rows];
export type Item = {
  id: string;
  slot: SlotId;
  /** 名前（「|」は、折り返してよい所） */
  name: string;
  /** ねだん（0 は、はじめから もっている） */
  price: number;
  /** 8 色からえらべる服の、はじめの色（0〜7） */
  tint?: number;
  front?: readonly Part[];
  back?: readonly Part[];
};

/** いつもの白いバンダナ（なにも かぶっていないとき） */
export const PLAIN = "plain";

/** 左の はね（右は、左右をかえした形） */
const CHOU: Rows = ["..kkkk...", ".kcccckk.", "kccwccCck", "kcccccccc", "kccccCccc", ".kccccccc", "..kkccccc", ".kccccccc", "kccwcccck", "kcccccck.", ".kccckk..", "..kkk...."];
const WING: Rows = ["kkk.......", "kwwkk.....", "kwwwwkk...", ".kwwwwwkk.", ".kwlwwwwwk", "..kwlwwwww", "..kkwlwwww", "...kwwlwww", "....kkwwww", "......kkkk"];
const flip = (rows: Rows): Rows => rows.map((r) => [...r].reverse().join(""));

export const ITEMS: readonly Item[] = [
  /* ── ぼうし ── */
  { id: PLAIN, slot: "hat", name: "白い|バンダナ", price: 0, front: [[0, 0, SPRITES.shiro.slice(0, 9)]] },
  { id: "dye", slot: "hat", name: "そめた|バンダナ", price: 8, tint: 4, front: [[1, 4, [".ccccccccccccc", "cc.CCCCCCCCCCC", "c............."]]] },
  { id: "ribbon", slot: "hat", name: "大きな|リボン", price: 10, tint: 7, front: [[2, -5, [
    ".kkkk...kkkk.",
    "kcwcckkkccwck",
    "kccccCcCcccck",
    "kcccCCcCCccck",
    "kccccCcCcccck",
    "kcccckkkcccck",
    ".kkkk...kkkk.",
  ]]] },
  { id: "straw", slot: "hat", name: "むぎわら|ぼうし", price: 12, tint: 0, front: [[0, -5, [
    "......kkkkkkk......",
    ".....kyyyyyyyk.....",
    "....kyyytyyytyk....",
    "....kytyyytyyyk....",
    "....kccccccccck....",
    "....kCCCCCCCCCk....",
    ".kkkkyyyyyyyyykkkk.",
    "kyytyyyytyyyytyyytk",
    ".kkkkkkkkkkkkkkkkk.",
  ]]] },
  { id: "santa", slot: "hat", name: "サンタ|ぼうし", price: 15, front: [[-3, -6, [
    "........kkkkkk.......",
    "......kkrrrrrrkk.....",
    "....kkrrrrrrrrrrk....",
    "...krrrrrrrrrrrrrk...",
    ".kkkkkkrrrrrrrrrrk...",
    "kwwwwk.krrrrrrrrrrk..",
    "kwwwwkkkkkkkkkkkkkkk.",
    "kwwwlkkwwwwwwwwwwwwwk",
    ".kllk.kwlwwlwwlwwlwwk",
    "..kk...kkkkkkkkkkkkk.",
  ]]] },
  { id: "neko", slot: "hat", name: "ねこみみ", price: 18, front: [[4, -4, ["kk.......kk", "kwk.....kwk", "khwk...kwhk", "khhk...khhk", "khhwkkkwhhk", "kwwwwwwwwwk", "kwwwwwwwwwk"]]] },
  { id: "hana", slot: "hat", name: "花かんむり", price: 22, front: [[1, -1, ["..k...k...k...k..", ".krkGkhkGkskGkok.", "kryrkhyhksyskoyok", "GkrkGkhkGkskGkokG", ".GkGGGkGGGkGGGkG."]]] },
  { id: "silk", slot: "hat", name: "シルク|ハット", price: 30, tint: 0, front: [[2, -8, [
    "...kkkkkkkkk...",
    "...kdddddmdk...",
    "...kdddddmdk...",
    "...kdddddmdk...",
    "...kdddddmdk...",
    "...kdddddmdk...",
    "...kccccccck...",
    "...kCCCCCCCk...",
    "kkkkkkkkkkkkkkk",
    "kdddddddddddmdk",
    ".kkkkkkkkkkkkk.",
  ]]] },
  { id: "crown", slot: "hat", name: "王かん", price: 60, front: [[2, -6, SPRITES.crown]] },
  /* ── かお ── */
  { id: "cheek", slot: "face", name: "ほっぺ", price: 0, front: [[6, 9, ["hhh.....h", "hhh.....h"]]] },
  { id: "heart", slot: "face", name: "ハート|シール", price: 5, tint: 0, front: [[6, 8, ["c.c", "ccc", ".c."]]] },
  { id: "glasses", slot: "face", name: "まるめがね", price: 10, tint: 0, front: [[4, 5, ["....ccccccc.", "...c....c..c", "cccc....c..c", "...c....c..c", "....cccc.cc."]]] },
  { id: "wink", slot: "face", name: "ウインク", price: 12, front: [[9, 6, ["....k", "kkk.k", ".w..w", ".k..k"]]] },
  { id: "hige", slot: "face", name: "くるくる|ひげ", price: 14, front: [[7, 8, ["T......T", "TT.TT.TT", ".TTTTTT.", "....kk.."]]] },
  { id: "sun", slot: "face", name: "サングラス", price: 20, front: [[4, 6, ["kkkkkkkkkkkkk", "...kdlddkdldk", "...kldddklddk", "....kkkk.kkk."]]] },
  /* ── くび ── */
  { id: "kerchief", slot: "neck", name: "首もと|バンダナ", price: 6, tint: 4, front: [[5, 11, ["cccccccccc", "kccwcccwck", ".kkccccck.", "...kcck...", "....kk...."]]] },
  { id: "bow", slot: "neck", name: "ちょう|ネクタイ", price: 10, tint: 0, front: [[6, 11, ["cc.....cc", "cccckcccc", "cccckcccc", "cc.....cc"]]] },
  { id: "bell", slot: "neck", name: "すず", price: 12, tint: 0, front: [[4, 11, ["cccccccccccc", "......kyyk..", ".....kywyyk.", ".....kyOOyk.", "......kkkk.."]]] },
  { id: "muffler", slot: "neck", name: "マフラー", price: 15, tint: 0, front: [[3, 11, [
    "kccCcccCcccCck",
    "kccCcccCcccCck",
    ".kkkkkkkkkkkk.",
    "..kccck.......",
    "..kCCCk.......",
    "..kccck.......",
    "..kkkkk.......",
  ]]] },
  { id: "beads", slot: "neck", name: "にじいろ|ビーズ", price: 20, front: [[5, 11, ["r........o", ".oy....hr.", "...gsbp..."]]] },
  { id: "medal", slot: "neck", name: "金メダル", price: 35, front: [[5, 11, ["rr......rr", ".rr....rr.", "..rkkkkr..", "..kyyyyk..", "..kywOyk..", "..kyOOyk..", "...kkkk..."]]] },
  /* ── てもち ── */
  { id: "flower", slot: "hand", name: "お花", price: 0, tint: 7, front: [[16, 3, ["..kkk..", ".kccck.", "kccyyck", "kccOOck", ".kccck.", "..kGk..", "...G.g.", "...Ggg.", ".kkG...", "...G..."]]] },
  { id: "onigiri", slot: "hand", name: "おにぎり", price: 5, front: [[16, 7, ["...kk...", "..kwwk..", ".kwwwwk.", ".kwwwwk.", "kwwddwwk", "kwwddwlk", ".kkkkkk."]]] },
  { id: "brush", slot: "hand", name: "絵筆", price: 8, tint: 3, front: [[16, 4, ["......kk", ".....kck", "....kcck", "...kkcck", "..ktmkk.", ".ktkkk..", "ktk.....", "kk......"]]] },
  { id: "note", slot: "hand", name: "おんぷ", price: 10, tint: 6, front: [[16, 3, ["....kkkk", "....kcck", "....kck.", "....kck.", "....kck.", ".kkkkck.", "kccccck.", "kcccck..", ".kkkk..."]]] },
  { id: "balloon", slot: "hand", name: "ふうせん", price: 12, tint: 0, front: [[17, -7, [
    "..kkk..",
    ".kccck.",
    "kcwccck",
    "kcwccck",
    "kccccck",
    ".kcCCk.",
    "..kCk..",
    "...k...",
    "...m...",
    "..m....",
    "..m....",
    "..m....",
    ".m.....",
    ".m.....",
    ".m.....",
    "m......",
    "m......",
    "m......",
    "m......",
  ]]] },
  { id: "book", slot: "hand", name: "本", price: 15, tint: 5, front: [[15, 8, ["kkkkkkkk", "kcccccck", "kcwwwwck", "kcccccck", "kcccccck", "kwwwwwlk", "kkkkkkkk"]]] },
  { id: "camera", slot: "hand", name: "カメラ", price: 25, front: [[14, 8, ["..kkk....", "kkkmkkkkk", "kdddkkdrk", "kddkllkdk", "kddkslkdk", "kdddkkddk", "kkkkkkkkk"]]] },
  /* ── せなか ── */
  { id: "tail", slot: "back", name: "ねこの|しっぽ", price: 10, back: [[-3, 7, [".kk....", "kwwk...", "kwwk...", ".kwk...", ".kwwkk.", "..kwwwk", "...kkww", ".....kk"]]] },
  { id: "pack", slot: "back", name: "リュック", price: 18, tint: 1, back: [[-2, 6, ["..kk...", ".kkkkk.", "kccccck", "kccccck", "kccccck", "kCCCCCk", "kCwwwCk", "kCCCCCk", ".kkkkk."]]] },
  { id: "cape", slot: "back", name: "マント", price: 28, tint: 0, back: [[0, 10, [
    "...kkkkkkkkkkkkkk...",
    "..kcccccccccccccck..",
    "..kcccccccccccccck..",
    ".kcccccccccccccccck.",
    ".kcccccccccccccccck.",
    "kcccccccccccccccccck",
    "kCccCccCccCccCccCcck",
    "kkkkkkkkkkkkkkkkkkkk",
  ]]], front: [[5, 11, ["cccccyOccc"]]] },
  { id: "chou", slot: "back", name: "ちょうの|はね", price: 40, tint: 4, back: [[-5, 2, CHOU], [16, 2, flip(CHOU)]] },
  { id: "wings", slot: "back", name: "紙の|つばさ", price: 50, back: [[-6, 2, WING], [15, 2, flip(WING)]] },
];

const BY_ID: ReadonlyMap<string, Item> = new Map(ITEMS.map((x) => [x.id, x]));
export const itemOf = (id: string | undefined) => (id === undefined ? undefined : BY_ID.get(id));
/** 「|」をとった名前 */
export const nameOf = (x: Item) => x.name.replace(/\|/g, "");

/* ───── 記録（localStorage の muchu-closet） ───── */

export type Closet = { v: 1; own: readonly string[]; wear: Readonly<Partial<Record<SlotId, string>>>; tint: Readonly<Record<string, number>> };
const KEY = "muchu-closet";
const EMPTY: Closet = { v: 1, own: [], wear: {}, tint: {} };
let cur: Closet = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

/** もっているか（ねだん 0 は、はじめから） */
export const owns = (c: Closet, x: Item) => x.price === 0 || c.own.includes(x.id);
/** いまの色（8 色からえらべない服は 0） */
export const tintOf = (c: Pick<Closet, "tint">, x: Item) => c.tint[x.id] ?? x.tint ?? 0;

function load(): Closet {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return EMPTY;
    const o = v as { own?: unknown; wear?: unknown; tint?: unknown };
    const own = Array.isArray(o.own) ? ITEMS.filter((x) => x.price > 0 && (o.own as unknown[]).includes(x.id)).map((x) => x.id) : [];
    const c: Closet = { v: 1, own, wear: {}, tint: {} };
    const wear: Partial<Record<SlotId, string>> = {};
    const tint: Record<string, number> = {};
    const w = o.wear && typeof o.wear === "object" ? (o.wear as Record<string, unknown>) : {};
    const t = o.tint && typeof o.tint === "object" ? (o.tint as Record<string, unknown>) : {};
    for (const x of ITEMS) {
      if (x.id !== PLAIN && w[x.slot] === x.id && owns(c, x)) wear[x.slot] = x.id;
      const n = t[x.id];
      if (x.tint !== undefined && typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 8) tint[x.id] = n;
    }
    return { v: 1, own, wear, tint };
  } catch {
    return EMPTY;
  }
}
/** いまの記録（押したときに読む。画面の部品の中では useCloset） */
export function getCloset(): Closet {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    cur = load();
  }
  return cur;
}
export function saveCloset(next: Closet) {
  cur = next;
  loaded = true;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは着ていられる */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) {
      cur = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const server = () => EMPTY;
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、なにも着ていない） */
export const useCloset = () => useSyncExternalStore(subscribe, getCloset, server);

/* ───── 絵を重ねる ───── */

type Box = readonly [left: number, top: number, right: number, bottom: number];
export type Paths = readonly { fill: string; d: string }[];
/** 着た姿（under：うしろのものと しろ・over：しろの手前のもの・box：描いた所 [左, 上, 右, 下]（しろの 18 × 18 をふくむ）） */
export type Figure = { under: Paths; over: Paths; box: Box };
export type Look = Pick<Closet, "wear" | "tint">;

/** 服をふくめた絵の広さ（マス）。よこは しろのまん中（9.5）を中心に */
export const STAGE = { x: -6, y: -9, w: 31, h: 28 } as const;

type Layer = { part: Part; tint: number };

/** 重ねた絵を、色ごとの線（path）にまとめる（横に続く同じ色は、1 つの四角に） */
function pathsOf(list: readonly Layer[]): Paths {
  const g = Array.from({ length: STAGE.h }, () => new Array<string>(STAGE.w).fill(""));
  for (const { part, tint } of list) {
    const [x0, y0, rows] = part;
    rows.forEach((row, j) => {
      const line = g[y0 + j - STAGE.y];
      for (let i = 0; i < row.length; i++) {
        const c = row[i] === "c" ? DYES[tint] : row[i] === "C" ? SHADES[tint] : PAL[row[i]];
        const k = x0 + i - STAGE.x;
        if (c && line && k >= 0 && k < STAGE.w) line[k] = c;
      }
    });
  }
  const by = new Map<string, string>();
  g.forEach((line, j) => {
    for (let i = 0; i < STAGE.w; ) {
      let n = 1;
      while (i + n < STAGE.w && line[i + n] === line[i]) n++;
      if (line[i]) by.set(line[i], `${by.get(line[i]) ?? ""}M${i + STAGE.x} ${j + STAGE.y}h${n}v1h-${n}z`);
      i += n;
    }
  });
  return [...by].map(([fill, d]) => ({ fill, d }));
}

const BASE: Layer = { part: [0, 0, SPRITES.shiro], tint: 0 };
/** 手前に重ねる順 */
const ORDER: readonly SlotId[] = ["back", "neck", "face", "hat", "hand"];
const figures = new Map<string, Figure>();
/** 描く所 [左, 上, 右, 下]（from をふくむ） */
const boxOf = (layers: readonly Layer[], from: Box): Box =>
  layers.reduce<Box>(([l, t, r, b], { part: [x, y, rows] }) => [Math.min(l, x), Math.min(t, y), Math.max(r, x + rows[0].length), Math.max(b, y + rows.length)], from);

/** 着た姿を組み立てる（同じ姿は、使い回す） */
export function figureOf(look: Look): Figure {
  const on = ORDER.flatMap((s) => {
    const x = itemOf(look.wear[s]);
    return x ? [{ x, tint: tintOf(look, x) }] : [];
  });
  const key = on.map(({ x, tint }) => `${x.id}${tint}`).join();
  const hit = figures.get(key);
  if (hit) return hit;
  const pick = (side: "back" | "front") => on.flatMap(({ x, tint }) => (x[side] ?? []).map((part): Layer => ({ part, tint })));
  const [back, front] = [pick("back"), pick("front")];
  const f: Figure = { under: pathsOf([...back, BASE]), over: pathsOf(front), box: boxOf([...back, ...front], [0, 0, 18, 18]) };
  if (figures.size > 200) figures.clear();
  figures.set(key, f);
  return f;
}

/** 服 1 つだけの絵（一覧の小さな見本に。box は、その服のある所） */
export type Piece = { paths: Paths; box: Box };
const pieces = new Map<string, Piece>();
export function pieceOf(x: Item, tint: number): Piece {
  const key = `${x.id}${tint}`;
  const hit = pieces.get(key);
  if (hit) return hit;
  const layers = [...(x.back ?? []), ...(x.front ?? [])].map((part): Layer => ({ part, tint }));
  const p: Piece = { paths: pathsOf(layers), box: boxOf(layers, [99, 99, -99, -99]) };
  pieces.set(key, p);
  return p;
}

export function PathList({ paths }: { paths: Paths }) {
  return paths.map((p) => <path key={p.fill} fill={p.fill} d={p.d} />);
}

/** しろ（いま着ているものつき）。ほかの所（しろをさがせ など）でも使えるように */
export function DressedShiro({ size = 40, className, fit = false }: { size?: number; className?: string; fit?: boolean }) {
  const f = figureOf(useCloset());
  const [x0, y0, x1, y1] = f.box;
  // fit：はみ出した所もふくめて、わくの中に（よこは まん中・足もとを下にそろえる）
  const s = fit ? Math.max(x1 - x0, y1 - y0) : 18;
  const view = fit ? `${(x0 + x1 - s) / 2} ${y1 - s} ${s} ${s}` : "0 0 18 18";
  return (
    <svg viewBox={view} width={size} height={size} shapeRendering="crispEdges" className={className} style={fit ? undefined : { overflow: "visible" }} aria-hidden="true">
      <PathList paths={f.under} />
      <PathList paths={f.over} />
    </svg>
  );
}
