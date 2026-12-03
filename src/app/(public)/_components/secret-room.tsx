"use client";

/*
 * しろのおへや（ひみつのホーム）。v0.44.0（2026-12-03 ユーザー「14 周目も足す」）。
 * 夢中コイン（secret-store.ts）で 家具を買って、人形の家のような 1 つのへやを かざる。家具の一覧・絵・おける所のきまり・記録は secret-room-data.ts。
 * - もっていない物を押すと、へやに ためしに出て［買う（N コイン）］［やめる］。足りないときは、あと何コインかだけ言う（せかさない）。払えてから、物を足す
 * - もっている物を押すと「どこに おく？」。うすく出た物を見ながら、へやの中を押す（引いて はなす）か［ここに おく］。かべがみ・ゆかは、押すと すぐかわる
 * - かざった物：押すと えらぶ（［むきを かえる］［しまう］）。引くか、えらんでから おきたい所を押すと動く。ますに そろう。おけない所では、もとにもどる
 * - キーボード：かざった物に Tab、矢印で動かす（じゃまな物は とびこす）、Enter で えらぶ、F で むき、Delete で しまう、Escape で やめる。おく所も 矢印と Enter
 * - ［おまかせ］（もっている物から）・［ぜんぶ 片づける］は、［もとに もどす］で もどせる。［写真をとる］は、保存のしかたが しろのおきがえと同じ
 * - しろ（着ている姿のまま）は、あいている ゆかを歩いて、すわったり、家具で休んだりする（見えているあいだだけ）。夜おそく（21〜5 時）は、ベッドがあると ねる。押すと しゃべる
 * - まどの外は、見ている人の時計で 朝・昼・夕方・夜。12〜2 月は 雪。夜は へやが少し暗くなり、ランプのまわりは明るい。かけ時計は、ほんとうの時刻
 * - 物を 1 つ かざるたびに（動かすのは数えない。［おまかせ］は、新しく かざった物があれば 1 回）きょうのおねがい track("room")。
 *   5 つ以上 かざったら、ひみつ「じぶんのへや」unlock("room")（かべがみ・ゆか・ためしに出した物は数えない）
 * - 指で引いてもページが動かないのは、へやの中の 物の上と、おく所・物を えらんでいるあいだだけ
 * - 音（［音を出す］の人だけ）。動きを減らす設定：しろは歩かない・まばたき・はねる・雪が動く、を しない
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import * as D from "./secret-room-data";
import { COLS, fits, getRoom, GOODS, goodsOf, limit, nameOf, nearest, owns, posOf, ROWS, WALL, type Goods, type Placed, type Room } from "./secret-room-data";
import { DressedShiro, DYES, figureOf, getCloset, PathList, useCloset, type Paths } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, primeAudio, spendCoins, todayKey, track, unlock, useCoins } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-room.css";

const { CELL, H, W } = D;
const FILE = "muchu-room.png";
const COIN_ART = ["...kkkkk...", ".kkyyyyykk.", ".kywyyyyyk.", "kywyykyyyOk", "kwyykwkyyOk", "kyykwwwkyOk", "kyyykwkyyOk", "kyyyykyyyOk", ".kyyyyyyOk.", ".kkyOOOOkk.", "...kkkkk..."];
/** とじた目（しろの絵の上。目を白くぬって、下に線） */
const SLEEP: Paths = [{ fill: "#ffffff", d: "M10 7h1v2h-1zM13 7h1v2h-1z" }, { fill: "#1f2547", d: "M9 8h2v1h-2zM13 8h2v1h-2z" }];
/** 一覧のタブ（しゅるい・名前・小さな絵の物） */
const CATS = [["kagu", "かぐ", "bed"], ["kazari", "かざり", "plant"], ["kabe", "かべ", "poster"], ["yuka", "ゆか", "rainbow"], ["big", "大きい", "tent"]] as const;
/** しろのことば */
const SAY = {
  put: ["いいね！", "すてき！", "わあ！", "ぴったり！"], base: ["きれい！", "いい かんじ", "わあ！"], buy: ["やった！", "わーい！"], away: ["すっきり"],
  auto: ["じゃーん！", "どう？", "きまり！"], poke: ["なあに？", "えへへ", "いい へや！", "いらっしゃい", "くつろぐ〜"], wake: ["むにゃ…", "もう すこし…"],
};
const NG = "そこには おけないよ。あいている所を 押してね";
const ARROWS: Record<string, readonly [number, number] | undefined> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** 夜の暗さ（ランプのまん中 → まわり → はし。ランプがないときは、はしの色だけ） */
const DARK = ["rgb(255 214 110 / 24%)", "rgb(255 214 110 / 8%)", "rgb(20 26 70 / 28%)"] as const;

/* ───── 小さな道具（乱数・時刻・画面の設定は、押したときと タイマーの中だけ） ───── */

const rnd = () => Math.random();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** 音（［音を出す］の人だけ。n は ド＝0 からの半音。つづけて鳴らすときは gap 秒ずつ） */
const tones = (list: readonly number[], kind: NoteKind, v: number, gap = 0.08, delay = 0) => {
  if (getSaved().sound) list.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, delay + i * gap));
};
const coinText = (n: number) => `${n}\u00a0コイン`;
const isBase = (g: Goods) => g.kind === "paper" || g.kind === "ground";
const placeName = (g: Goods) => (g.kind === "wall" || g.kind === "paper" ? "かべ" : "ゆか");
const whereText = (x: number, y: number) => `左から ${x + 1}、上から ${y + 1}`;
const vars = (o: Record<string, number>, z?: number) => ({ ...o, zIndex: z }) as CSSProperties;
/** 画面の所 → へやのドット（min は、44px ぶんのドット） */
const dotAt = (el: HTMLElement, cx: number, cy: number) => {
  const r = el.getBoundingClientRect();
  return { px: ((cx - r.left - el.clientLeft) / el.clientWidth) * W, py: ((cy - r.top - el.clientTop) / el.clientHeight) * H, min: (44 / el.clientWidth) * W };
};
/** はじめに見せる、おく所 */
const firstSpot = (items: readonly Placed[], g: Goods) => (g.kind === "wall" ? nearest(items, g, 1, 1) : nearest(items, g, Math.round(6.5 - g.w / 2), g.kind === "rug" ? 8 : 7));

/** 見ている人の時計（月 × 1440 ＋ 分）。サーバーでは 6 月の昼。手元では、__muchuRoom.at で かえられる */
const NOON = 5 * 1440 + 720;
let devAt: number | null = null;
const clockKey = () => ((d: Date) => devAt ?? d.getMonth() * 1440 + d.getHours() * 60 + d.getMinutes())(new Date());
const clockSub = (f: () => void) => {
  const t = window.setInterval(f, 15_000);
  return () => window.clearInterval(t);
};

/* ───── しろ（ゆかの上の よこ 2 ます。歩く道は、あいている ますだけ） ───── */

type Kid = { x: number; y: number; f: 1 | -1; act: "stand" | "walk" | "sit"; on?: string };
type Bag = { kid: Kid; path: number[]; goal?: string; timer: number };
const KID0: Kid = { x: 5, y: 8, f: 1, act: "stand" };
const cellOf = (n: number) => [n % COLS, Math.floor(n / COLS)] as const;
const vacant = (items: readonly Placed[], x: number, y: number) =>
  x >= 0 && x <= COLS - 2 && y >= WALL && y < ROWS && !items.some((p) => ((g) => g?.kind === "floor" && x < p.x + g.w && p.x < x + 2 && y >= p.y && y < p.y + g.h)(goodsOf(p.id)));
/** あいている所のうち、いちばん近います */
function nearOpen(items: readonly Placed[], k: Kid): Kid {
  const far = ([x, y]: readonly [number, number]) => Math.hypot(x - k.x, y - k.y);
  const [x, y] = Array.from({ length: COLS * ROWS }, (_, n) => cellOf(n)).filter((c) => vacant(items, ...c)).sort((a, b) => far(a) - far(b))[0] ?? [k.x, k.y];
  return { x, y, f: k.f, act: "stand" };
}
/** しろの絵の左上（ドット）・重ねる順・すわっているか・むき */
function kidAt(k: Kid, items: readonly Placed[]) {
  const p = k.on ? items.find((q) => q.id === k.on) : undefined;
  const g = goodsOf(p?.id);
  if (!p || !g?.seat) return { l: k.x * CELL - 1, t: (k.y + 1) * CELL - 19, z: 12 + (k.y + 1) * 4, sit: k.act === "sit", f: k.f };
  const [sx, up, , how] = g.seat;
  const a = D.artOf(g);
  const [l, t] = posOf(g, p.x, p.y);
  return { l: l + (p.f ? a.w - 18 - sx : sx), t: t + a.h - up - 18, z: D.depthOf(g, p.y) + (how === "back" ? -1 : 1), sit: how === "sit", f: how === "sit" && p.f ? -1 : 1 };
}
/** しろの つぎの動き（かえすのは、そのつぎまでの ミリ秒と、ひとこと） */
function stepKid(b: Bag): [ms: number, say?: string] {
  const { items } = getRoom();
  const { late } = D.timeOf(clockKey());
  const k = b.kid;
  const n = b.path.shift();
  if (n !== undefined && vacant(items, ...cellOf(n))) {
    const [x, y] = cellOf(n);
    b.kid = { x, y, f: x === k.x ? k.f : x > k.x ? 1 : -1, act: "walk" };
    return [500];
  }
  // 着いた（とちゅうが ふさがっていたら、そこで止まる）：家具で休む・すわる・立つ
  const goal = n === undefined ? goodsOf(items.find((p) => p.id === b.goal)?.id) : undefined;
  Object.assign(b, { path: [], goal: undefined });
  if (goal) {
    b.kid = { ...k, act: "sit", on: goal.id };
    return [7000 + rnd() * 6000, goal.id === "bed" && late ? undefined : goal.seat?.[2]];
  }
  if (k.act === "walk") {
    b.kid = { ...k, act: rnd() < 0.35 ? "sit" : "stand" };
    return [2500 + rnd() * 4500, !items.length && rnd() < 0.5 ? "ひろいね〜" : undefined];
  }
  if (k.on === "bed" && late) return [6000, "Zzz…"];
  if (k.on) {
    b.kid = { ...k, act: "stand", on: undefined };
    return [1200];
  }
  // 歩いて行けるます（近い順）と、その 1 つ前のます
  const prev = new Map<number, number>([[k.y * COLS + k.x, -1]]);
  for (const m of prev.keys())
    for (const [dx, dy] of Object.values(ARROWS) as [number, number][]) {
      const [x, y] = [(m % COLS) + dx, Math.floor(m / COLS) + dy];
      if (vacant(items, x, y) && !prev.has(y * COLS + x)) prev.set(y * COLS + x, m);
    }
  // つぎに行く所：家具のとなり（夜おそくは ベッド）か、あいている所
  const seats = items.filter((p) => goodsOf(p.id)?.seat);
  const seat = (late ? seats.find((p) => p.id === "bed") : undefined) ?? (seats.length && rnd() < 0.45 ? pick(seats) : undefined);
  const g = goodsOf(seat?.id);
  const cells = [...prev.keys()];
  const to = seat && g && cells.find((m) => ((x, y) => Math.max(seat.x - x - 2, x - seat.x - g.w, seat.y - y - 1, y - seat.y - g.h) <= 0)(...cellOf(m)));
  if (to !== undefined) b.goal = seat?.id;
  for (let c = to ?? pick(cells); (prev.get(c) ?? -1) >= 0; c = prev.get(c) ?? -1) b.path.unshift(c);
  return [b.path.length || b.goal ? 60 : 3000];
}

/* ───── 絵 ───── */

const CoinIcon = ({ size = 22 }: { size?: number }) => <Pixels rows={COIN_ART} size={size} className="hs-ro-coin" />;
/** 「|」の所で折り返してよい文（「| 」は、あいだを あける） */
const Keep = ({ text }: { text: string }) => text.split("|").flatMap((w) => [w[0] === " " ? " " : "", <span key={w} className="keep">{w}</span>]);
const Btn = ({ main, ...p }: ComponentProps<"button"> & { main?: boolean }) => <button type="button" className={main ? "hm-btn hm-btn--main" : "hm-btn"} {...p} />;

/** 物の絵（ゆかの物は、足もとに かげ。かけ時計は、はり） */
function pathsOf(g: Goods, min: number): Paths {
  const { w, h, paths } = D.artOf(g);
  if (g.kind === "floor") return [{ fill: "rgb(31 37 71 / 18%)", d: `M1 ${h}h${w - 2}v1h-${w - 2}z` }, ...paths];
  return g.id === "clock" ? [...paths, { fill: "#3b3f4f", d: D.handsOf(min) }] : paths;
}
/** 一覧の小さな絵（かべがみ・ゆかは、もよう） */
function Thumb({ g, size }: { g: Goods; size: number }) {
  const { w, h, paths } = D.artOf(g);
  const s = Math.max(w, h, 18) + 2;
  const base = isBase(g);
  return (
    <svg className={base ? "hs-ro-sw" : undefined} viewBox={base ? "0 0 28 22" : `${(w - s) / 2} ${(h - s) / 2} ${s} ${s}`} width={size} height={base ? (size * 22) / 28 : size} shapeRendering="crispEdges" aria-hidden="true">
      <PathList paths={base ? D.sheetOf(g, 28, 22) : g.kind === "wall" ? pathsOf(g, 610) : paths} />
    </svg>
  );
}

/* ───── 写真（canvas。1080 × 1080。ほかの「画像で保存」と同じ 8 色のふち） ───── */

async function photoBlob(r: Room, kid: Kid, t: D.Time, font: string): Promise<Blob> {
  const [S, T, U, L, TOP] = [1080, 20, 9, 72, 238];
  const foot = `${todayKey().replace(/-/g, ".")}　エンカレ夢中万博`;
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, `しろのおへや${foot}`), wait(1500)]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const cv = Object.assign(document.createElement("canvas"), { width: S, height: S });
  const x = cv.getContext("2d");
  if (!x) throw new Error("no canvas");
  const box = (c: string | CanvasGradient, l: number, top: number, w: number, h: number) => {
    x.fillStyle = c;
    x.fillRect(l, top, w, h);
  };
  /** 絵を描く（flip は、左右をかえるときの絵の幅。cut は、そこから下を描かない） */
  const draw = (paths: Paths, l: number, top: number, flip = 0, cut = H) => {
    x.save();
    x.beginPath();
    x.rect(-40, -40, W + 80, 40 + cut);
    x.clip();
    x.translate(l + flip, top);
    if (flip) x.scale(-1, 1);
    for (const p of paths) {
      x.fillStyle = p.fill;
      x.fill(new Path2D(p.d));
    }
    x.restore();
  };
  // 空と草・8 色のふち・家
  box("#d8f0fc", 0, 0, S, S);
  box("#2f8f57", 0, TOP + H * U - 20, S, S);
  box("#5fbe85", 0, TOP + H * U - 14, S, S);
  for (let i = 0; i * T < S; i++) for (const [k, y] of [[i, 0], [i + 4, S - T]]) box(DYES[k % 8], i * T, y, T, T);
  for (let j = 1; (j + 1) * T < S; j++) for (const [k, l] of [[j + 2, 0], [j + 6, S - T]]) box(DYES[k % 8], l, j * T, T, T);
  box("#1f2547", L - 9, TOP - 9, W * U + 18, H * U + 18);
  x.save();
  x.translate(L - 9, TOP - 14 * U);
  x.scale(U, U);
  draw(D.ROOF, 0, 0);
  // へやの中（奥から）
  x.translate(1, 14);
  x.beginPath();
  x.rect(0, 0, W, H);
  x.clip();
  draw(D.baseOf(r.wall, r.floor, t), 0, 0);
  if (t.snow) draw(D.FLAKES, 0, 0);
  const k = kidAt(kid, r.items);
  const fig = figureOf(getCloset());
  const layers = r.items.flatMap((p) => {
    const g = goodsOf(p.id);
    return g ? [{ z: D.depthOf(g, p.y), go: () => draw(pathsOf(g, t.min), ...posOf(g, p.x, p.y), p.f ? D.artOf(g).w : 0) }] : [];
  });
  layers.push({ z: k.z, go: () => draw([...(k.sit ? [] : [{ fill: "rgb(31 37 71 / 18%)", d: "M4 18h12v1h-12z" }]), ...fig.under, ...fig.over, ...(kid.on === "bed" && t.late ? SLEEP : [])], k.l, k.t + (k.sit ? 3 : 0), k.f < 0 ? 18 : 0, k.sit ? k.t + 18 : H) });
  for (const a of layers.sort((p, q) => p.z - q.z)) a.go();
  if (t.night) {
    const at = D.lampOf(r.items);
    const gr = at && x.createRadialGradient(at[0], at[1], 2, at[0], at[1], 58);
    DARK.forEach((c, i) => gr?.addColorStop([0, 0.36, 1][i], c));
    box(gr ?? DARK[2], 0, 0, W, H);
  }
  x.restore();
  for (const [s, cy, size, color] of [["しろのおへや", 70, 54, "#1f2547"], [foot, 1016, 30, "#10331f"]] as const) {
    Object.assign(x, { font: `${size}px ${font}`, textAlign: "center", textBaseline: "middle", fillStyle: color });
    x.fillText(s, S / 2, cy);
  }
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
  cv.width = cv.height = 0;
  if (!blob) throw new Error("no image");
  return blob;
}

/* ───── 画面 ───── */

/** shop：もっていない物を ためしに・put：おく所を えらんでいる・sel：かざった物を えらんでいる */
type Mode = { t: "idle" } | { t: "shop" | "sel"; id: string } | { t: "put"; id: string; x: number; y: number; f: 0 | 1 };
type Drag = { pid: number; id?: string; kid: boolean; px: number; py: number; x: number; y: number; moved: boolean };
const IDLE: Mode = { t: "idle" };

export function SecretRoom() {
  const coins = useCoins();
  const room = D.useRoom();
  const time = D.timeOf(useSyncExternalStore(clockSub, clockKey, () => NOON));
  const face = useCloset().wear.face;
  const roomRef = useRef<HTMLDivElement>(null);
  const dlgRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const bag = useRef<Bag>({ kid: KID0, path: [], timer: 0 });
  /** さいごに、キーボードで押したか（指・マウスなら、フォーカスを動かさない） */
  const byKey = useRef(false);
  const [cat, setCat] = useState<D.CatId>("kagu");
  const [mode, setMode] = useState<Mode>(IDLE);
  /** 引いている物（とちゅうの場所） */
  const [lift, setLift] = useState<{ id: string; x: number; y: number; ok: boolean } | null>(null);
  /** できなかったわけ（n が変わるたびに、ゆれる） */
  const [note, setNote] = useState({ n: 0, text: "" });
  /** ［もとに もどす］で もどる かざり方 */
  const [undo, setUndo] = useState<Room | null>(null);
  const [kid, setKid] = useState<Kid>(KID0);
  const [say, setSay] = useState({ n: 0, text: "", hop: false });
  const [msg, setMsg] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);

  // 手元（next dev）で確かめるときだけ
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __muchuRoom?: unknown };
    const b = bag.current;
    // at：時計をかえる（月 × 1440 ＋ 分。null で ほんとうの時刻）・kid：しろの場所をかえる
    const at = (v: number | null) => {
      devAt = v;
      D.saveRoom({ ...getRoom() });
    };
    const move = (k: Partial<Kid>) => {
      window.clearTimeout(b.timer);
      setKid(Object.assign(b, { path: [], goal: undefined, kid: { ...KID0, ...k } }).kid);
    };
    w.__muchuRoom = { coins: addCoins, get: getRoom, set: (r: unknown) => D.saveRoom(D.cleanRoom(r)), items: GOODS, at, kid: move };
    return () => {
      delete w.__muchuRoom;
    };
  }, []);
  // しろが動く（この章が見えているあいだだけ。動きを減らす設定では動かない）
  useEffect(() => {
    const el = roomRef.current;
    const b = bag.current;
    if (!el || typeof IntersectionObserver !== "function" || still()) return;
    const later = (ms: number) => {
      window.clearTimeout(b.timer);
      b.timer = window.setTimeout(() => {
        if (document.hidden) return later(2000);
        const [next, text] = stepKid(b);
        setKid(b.kid);
        if (text) setSay((s) => ({ n: s.n + 1, text, hop: false }));
        later(next);
      }, ms);
    };
    const io = new IntersectionObserver((es) => (es[es.length - 1].isIntersecting ? later(1500) : window.clearTimeout(b.timer)), { threshold: 0.3 });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(b.timer);
    };
  }, []);
  // しろのいる所に 物をおいたら（休んでいる物を しまったら）、どく
  useEffect(() => {
    const b = bag.current;
    const t = window.setTimeout(() => {
      if (b.kid.on ? room.items.some((p) => p.id === b.kid.on) : vacant(room.items, b.kid.x, b.kid.y)) return;
      Object.assign(b, { path: [], goal: undefined, kid: nearOpen(room.items, b.kid) });
      setKid(b.kid);
    }, 80);
    return () => window.clearTimeout(t);
  }, [room.items]);
  // 物の上から指で引いたときは、ページを動かさない（あいている所からは、動かせる）
  useEffect(() => {
    const el = roomRef.current;
    const onTouch = (e: TouchEvent) => {
      const d = el && e.touches.length === 1 && dotAt(el, e.touches[0].clientX, e.touches[0].clientY);
      if (d && D.hitAt(getRoom().items, d.px, d.py, d.min)) e.preventDefault();
    };
    el?.addEventListener("touchstart", onTouch, { passive: false });
    return () => el?.removeEventListener("touchstart", onTouch);
  }, []);
  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const now = mode.t === "idle" ? undefined : goodsOf(mode.id);
  const trying = mode.t === "shop" && now && !owns(room, now) ? now : undefined;
  const picked = mode.t === "sel" ? room.items.find((p) => p.id === mode.id) : undefined;
  const lack = trying ? Math.max(0, trying.price - coins) : 0;
  const spot = trying && !isBase(trying) ? firstSpot(room.items, trying) : null;
  const ghost = mode.t === "put" && now ? { g: now, x: mode.x, y: mode.y, f: mode.f } : trying && spot ? { g: trying, ...spot, f: 0 as const } : null;
  const ghostOk = !!ghost && fits(room.items, ghost.g, ghost.x, ghost.y);
  const lifted = goodsOf(lift?.id);
  const foot = mode.t === "put" && ghost ? { ...ghost, ok: ghostOk } : lift && lifted ? { ...lift, g: lifted } : null;
  const zone = foot?.g ?? (picked ? now : undefined);
  const k = kidAt(kid, room.items);
  const asleep = kid.on === "bed" && time.late;
  const snore = asleep && !say.hop;
  const lamp = D.lampOf(room.items);
  const goods = GOODS.filter((g) => g.price > 0);
  const got = goods.filter((g) => owns(room, g)).length;

  const tell = (s: string) => setMsg((m) => (m === s ? `${s}\u00a0` : s));
  const quiet = () => setNote((c) => (c.text ? { n: c.n, text: "" } : c));
  const go = (m: Mode) => {
    setMode(m);
    quiet();
  };
  const warn = (s: string) => {
    setNote((c) => ({ n: c.n + 1, text: s }));
    tell(s);
    tones([-5], "pop", 0.3);
  };
  const cheer = (list: readonly string[]) => setSay((s) => ({ n: s.n + 1, text: pick(list), hop: true }));
  /** へやが見える所まで（見えていれば、動かさない） */
  const showRoom = () => requestAnimationFrame(() => roomRef.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }));
  const focusSoon = (get: () => HTMLElement | null | undefined) => {
    if (byKey.current) requestAnimationFrame(() => get()?.focus({ preventScroll: true }));
  };
  const cardOf = (id: string) => listRef.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
  const itemOf = (id: string) => roomRef.current?.querySelector<HTMLElement>(`[data-item="${id}"]`);
  const save = (r: Room) => {
    setUndo(null);
    D.saveRoom(r);
  };

  /* ── おく・動かす・むき・しまう ── */

  /** 新しく かざったあと：おねがい（1 回）・ひみつ（5 つ以上） */
  const reward = (r: Room, fresh: boolean) => {
    if (fresh) track("room");
    if (r.items.length >= 5) unlock("room");
  };
  const startPut = (g: Goods, lead = "") => {
    const s = firstSpot(getRoom().items, g);
    go(s ? { t: "put", id: g.id, ...s, f: 0 } : IDLE);
    if (!s) return warn(`${lead}おく所が ないよ。なにかを しまってね`);
    showRoom();
    if (!lead) tones([7], "pluck", 0.35);
    tell(`${lead}「${nameOf(g)}」を どこに おきますか。${placeName(g)}の すきな所を押してください（矢印キーで動かして、Enter で おく）`);
    focusSoon(() => roomRef.current?.querySelector<HTMLElement>(".is-ghost"));
  };
  const place = (g: Goods, x: number, y: number, f: 0 | 1) => {
    const r = getRoom();
    if (!owns(r, g) || !fits(r.items, g, x, y)) return warn(NG);
    const next: Room = { ...r, items: [...r.items.filter((p) => p.id !== g.id), { id: g.id, x, y, f }] };
    save(next);
    go(IDLE);
    cheer(SAY.put);
    tones([0], "pop", 0.5);
    tones([12], "box", 0.35, 0, 0.07);
    tell(`「${nameOf(g)}」を おきました。かざったもの ${next.items.length}`);
    focusSoon(() => itemOf(g.id));
    reward(next, !r.items.some((p) => p.id === g.id));
  };
  const change = (id: string, to: Partial<Placed>) => {
    const r = getRoom();
    save({ ...r, items: r.items.map((p) => (p.id === id ? { ...p, ...to } : p)) });
  };
  const moveTo = (p: Placed, g: Goods, x: number, y: number) => {
    if (p.x === x && p.y === y) return;
    change(p.id, { x, y });
    quiet();
    tones([4], "pop", 0.45);
    tell(`「${nameOf(g)}」を 動かしました。${whereText(x, y)}`);
  };
  const turn = (p = picked) => {
    primeAudio();
    tones([9], "pluck", 0.4);
    if (p) change(p.id, { f: p.f ? 0 : 1 });
    else if (mode.t === "put") setMode({ ...mode, f: mode.f ? 0 : 1 });
    tell("むきを かえました");
  };
  const putAway = (g: Goods) => {
    primeAudio();
    const r = getRoom();
    save({ ...r, items: r.items.filter((p) => p.id !== g.id) });
    go(IDLE);
    cheer(SAY.away);
    tones([7, 0], "pop", 0.35);
    tell(`「${nameOf(g)}」を しまいました。かざったもの ${getRoom().items.length}`);
    focusSoon(() => roomRef.current);
  };
  /** えらぶのを おわる */
  const done = () => {
    const id = mode.t === "idle" ? "" : mode.id;
    go(IDLE);
    tones([2], "pop", 0.3);
    if (id) focusSoon(() => (mode.t === "sel" ? itemOf(id) : cardOf(id)));
  };
  const choose = (g: Goods) => {
    if (picked?.id === g.id) return done();
    go({ t: "sel", id: g.id });
    tones([7], "pop", 0.4);
    tell(`「${nameOf(g)}」を えらびました`);
  };
  /** かざった物・おく所の キーボード */
  const onItemKey = (e: ReactKeyboardEvent, g: Goods, p?: Placed) => {
    const from = p ?? (mode.t === "put" ? mode : null);
    const dir = ARROWS[e.key];
    const flips = e.key === "f" || e.key === "F";
    if (!from || e.ctrlKey || e.metaKey || e.altKey || !(dir || flips || e.key === "Delete" || e.key === "Backspace")) return;
    e.preventDefault();
    byKey.current = true;
    if (flips) return turn(p);
    if (!dir) return p ? putAway(g) : done();
    // となりの、おける所（じゃまな物は とびこす）
    const n = Array.from({ length: COLS }, (_, i) => i + 1).find((i) => fits(getRoom().items, g, from.x + dir[0] * i, from.y + dir[1] * i));
    if (!n) return warn("そっちには おけないよ");
    const [x, y] = [from.x + dir[0] * n, from.y + dir[1] * n];
    if (p) return moveTo(p, g, x, y);
    if (mode.t === "put") setMode({ ...mode, x, y });
    quiet();
    tones([4], "pop", 0.25);
    tell(whereText(x, y));
  };

  /* ── 指・マウス ── */

  const at = (e: ReactPointerEvent<HTMLDivElement>) => dotAt(e.currentTarget, e.clientX, e.clientY);
  /** 押した所に おく（はなれた所・おけない所なら、わけを言う） */
  const drop = (g: Goods, px: number, py: number, put: (x: number, y: number) => void) => {
    const a = D.aimAt(g, px, py);
    const s = a.zone && nearest(getRoom().items, g, a.x, a.y, 1.5);
    if (s) return put(s.x, s.y);
    warn(a.zone ? NG : `${placeName(g)}の ものだよ。${placeName(g)}を 押してね`);
    const back = nearest(getRoom().items, g, a.x, a.y);
    if (mode.t === "put" && back) setMode({ ...mode, ...back });
  };
  const aim = (px: number, py: number) => {
    const a = mode.t === "put" && now ? D.aimAt(now, px, py) : null;
    if (a?.zone && mode.t === "put" && (a.x !== mode.x || a.y !== mode.y)) setMode({ ...mode, x: a.x, y: a.y });
  };
  /** 引いている物の場所 */
  const dragTo = (d: Drag, g: Goods, px: number, py: number) => {
    const row = d.y + Math.round((py - d.py) / CELL);
    const y = g.kind === "wall" ? limit(row, 0, WALL - g.h) : limit(row, WALL, ROWS - g.h);
    const x = limit(d.x + Math.round((px - d.px) / CELL), 0, COLS - g.w);
    return { id: g.id, x, y, ok: Math.abs(row - y) < 2 && fits(getRoom().items, g, x, y) };
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    byKey.current = false;
    const { px, py, min } = at(e);
    const hit = mode.t === "put" ? undefined : D.hitAt(getRoom().items, px, py, min);
    const g = goodsOf(hit?.id);
    const onKid = mode.t !== "put" && px > k.l + 2 && px < k.l + 17 && py > k.t && py < k.t + 18 && (!hit || !g || k.z > D.depthOf(g, hit.y));
    drag.current = { pid: e.pointerId, id: hit?.id, kid: onKid, px, py, x: hit?.x ?? 0, y: hit?.y ?? 0, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、へやの中なら動かせる */
    }
    aim(px, py);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const { px, py } = at(e);
    if (mode.t === "put" && (d ? d.pid === e.pointerId : e.pointerType === "mouse")) return aim(px, py);
    const g = goodsOf(d?.id);
    if (!d || !g || d.pid !== e.pointerId || (!d.moved && Math.hypot(px - d.px, py - d.py) < 2.5)) return;
    if (!d.moved) {
      d.moved = true;
      go({ t: "sel", id: g.id });
      tones([7], "pop", 0.4);
    }
    const s = dragTo(d, g, px, py);
    setLift((l) => (l && l.id === s.id && l.x === s.x && l.y === s.y && l.ok === s.ok ? l : s));
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pid !== e.pointerId) return;
    drag.current = null;
    setLift(null);
    if (e.type === "pointercancel") return;
    const { px, py } = at(e);
    const g = goodsOf(d.id);
    const p = getRoom().items.find((q) => q.id === d.id);
    if (mode.t === "put") {
      if (now) drop(now, px, py, (x, y) => place(now, x, y, mode.f));
    } else if (d.moved && g && p) {
      const s = dragTo(d, g, px, py);
      if (s.ok) moveTo(p, g, s.x, s.y);
      else warn("そこには おけないよ。もとの所に もどしたよ");
    } else if (d.kid) {
      cheer(asleep ? SAY.wake : SAY.poke);
      tones(asleep ? [0, -5] : [12, 16], "pop", 0.4);
    } else if (p && g) choose(g);
    else if (picked && now) drop(now, px, py, (x, y) => moveTo(picked, now, x, y));
  };

  /* ── 一覧・買う・おまかせ ── */

  const setBase = (g: Goods, lead = "") => {
    save({ ...getRoom(), [g.kind === "paper" ? "wall" : "floor"]: g.id });
    go(IDLE);
    cheer(SAY.base);
    tones([4], "swish", 0.3);
    tones([12], "box", 0.35, 0, 0.1);
    tell(`${lead}${placeName(g)}を「${nameOf(g)}」に しました`);
    focusSoon(() => cardOf(g.id));
  };
  const tap = (g: Goods) => {
    primeAudio();
    const r = getRoom();
    if (!owns(r, g)) {
      if (trying?.id === g.id) return done();
      go({ t: "shop", id: g.id });
      showRoom();
      tones([7], "pluck", 0.4);
      const short = g.price - getSaved().coins;
      tell(`「${nameOf(g)}」${coinText(g.price)}。${short > 0 ? `買うには、あと ${coinText(short)}` : "買いますか"}`);
      return focusSoon(() => dlgRef.current?.querySelector("button"));
    }
    if (isBase(g)) return setBase(g);
    if (!r.items.some((p) => p.id === g.id)) return startPut(g);
    showRoom();
    choose(g);
    focusSoon(() => itemOf(g.id));
  };
  const buy = () => {
    if (!trying) return;
    primeAudio();
    const r = getRoom();
    // 払えてから、物を足す（ほかのタブで使って足りなくなったときは、足さない）
    if (owns(r, trying)) return go(IDLE);
    if (!spendCoins(trying.price)) return warn("コインが たりなかったよ");
    save({ ...r, own: [...r.own, trying.id] });
    (isBase(trying) ? setBase : startPut)(trying, `「${nameOf(trying)}」を 買いました。のこり ${coinText(getSaved().coins)}。`);
    cheer(SAY.buy);
    tones([12, 16, 19, 24], "chip", 0.4);
  };
  /** かざり方を まとめてかえる（つづけて押しても、自分で さいごに かざった形に もどせる） */
  const swap = (next: Room, words: readonly string[], text: string) => {
    const r = getRoom();
    setUndo((u) => u ?? r);
    D.saveRoom(next);
    go(IDLE);
    cheer(words);
    tell(`${text}［もとに もどす］で もどせます`);
  };
  const auto = () => {
    primeAudio();
    const r = getRoom();
    // 何回か ためして、いちばん たくさん かざれたもの
    const next = [1, 2, 3].map(() => D.arrange(r, rnd)).sort((a, b) => b.items.length - a.items.length)[0];
    swap(next, SAY.auto, `おまかせで、${next.items.length}\u00a0つ かざりました。`);
    showRoom();
    tones([0], "swish", 0.35);
    tones([0, 4, 7], "box", 0.4, 0.09, 0.12);
    reward(next, next.items.some((p) => !r.items.some((q) => q.id === p.id)));
  };
  const clear = () => {
    primeAudio();
    const r = getRoom();
    if (!r.items.length) return warn("かざったものは ないよ");
    swap({ ...r, items: [] }, SAY.away, "ぜんぶ 片づけました。");
    tones([7, 4, 0], "pop", 0.35);
  };
  const back = () => {
    if (!undo) return;
    primeAudio();
    // 買った物は そのまま（かざり方だけ もどす）
    save({ ...undo, own: getRoom().own });
    tones([4], "swish", 0.3);
    tell("もとに もどしました");
    focusSoon(() => roomRef.current);
  };

  /** 写真（しろのおきがえと同じ：スマホは「共有」から → できなければ画像を大きく見せて長押し。パソコンはファイル） */
  const shoot = async () => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    go(IDLE);
    try {
      const h = document.getElementById("hs-ro-h");
      const blob = await photoBlob(getRoom(), kid, time, (h ? getComputedStyle(h).fontFamily : "") || "sans-serif");
      setFlash((n) => n + 1);
      showRoom();
      tones([12], "swish", 0.4);
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろのおへや" });
          return setSaid("写真を、共有の画面に出しました。");
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      if (touch) {
        setPreview(url);
        return setSaid("写真を出しました。長押しして保存してください。");
      }
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      tones([0, 7, 12], "bell", 0.35);
      setSaid(`写真を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };
  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };
  const onPreviewKey = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") closePreview();
    // Tab は、窓の中のボタン（1 つ）だけ
    if (e.key === "Tab") e.preventDefault();
  };

  /* ── 見た目 ── */

  /** かざった物・おく所の うすい物・ためしに出した物 */
  const thing = (g: Goods, p: Pick<Placed, "x" | "y" | "f">, z: number, cls: string, placed?: Placed) => {
    const { w, h } = D.artOf(g);
    const [l, t] = posOf(g, p.x, p.y);
    const tall = g.kind === "floor" ? h + 1 : h;
    return (
      <button
        key={placed ? g.id : "ghost"}
        type="button"
        data-item={placed ? g.id : undefined}
        inert={!placed && !!trying}
        className={`hs-ro-it${p.f ? " is-f" : ""}${cls}`}
        style={vars({ "--l": l, "--t": t, "--w": w, "--h": tall }, z)}
        aria-pressed={placed ? picked?.id === g.id : undefined}
        aria-label={`${placed ? "" : "ここに おく："}${nameOf(g)}（${placeName(g)}、${whereText(p.x, p.y)}）`}
        aria-describedby="hs-ro-help"
        onClick={(e) => {
          // 指・マウスは、へや（onUp）で受ける。ここは、キーボードと 読み上げ
          if (e.detail === 0) void (placed ? choose(g) : place(g, p.x, p.y, p.f));
        }}
        onKeyDown={(e) => onItemKey(e, g, placed)}
      >
        <svg viewBox={`0 0 ${w} ${tall}`} shapeRendering="crispEdges" aria-hidden="true">
          <PathList paths={pathsOf(g, time.min)} />
        </svg>
      </button>
    );
  };
  const card = (g: Goods) => {
    const own = owns(room, g);
    const placed = room.items.some((p) => p.id === g.id);
    const using = room.wall === g.id || room.floor === g.id;
    const on = now?.id === g.id && (mode.t !== "shop" || !!trying);
    const cls = `hs-ro-card${own ? " is-own" : g.price > coins ? " is-far" : ""}${placed || using ? " is-on" : ""}${on ? " is-now" : ""}`;
    return (
      <li key={g.id}>
        <button type="button" data-id={g.id} className={cls} aria-pressed={on || using} onClick={() => tap(g)}>
          <span className="hs-ro-pic"><Thumb g={g} size={64} /></span>
          <span className="hs-ro-name"><Keep text={g.name} /></span>
          <span className="hs-ro-st">
            {own ? (placed ? "かざり中" : using ? "つかい中" : "もっている") : <CoinIcon />}
            {!own && <b>{g.price}</b>}
            {!own && <span className="sr-only">コイン</span>}
          </span>
        </button>
      </li>
    );
  };
  const flipBtn = <Btn onClick={() => turn()}><span>むきを<br />かえる</span></Btn>;
  const stopBtn = <Btn onClick={done}>やめる</Btn>;
  // へやの下の札：見出し・物の名前・ひとこと・ボタン
  const [tag, text, btns] = trying
    ? ["お店", lack ? `${coinText(trying.price)}。|買うには、あと ${coinText(lack)}` : "買うと、|すぐに かざれるよ", <>{!lack && <Btn main onClick={buy}><span>買う<span className="keep">{`（${coinText(trying.price)}）`}</span></span></Btn>}{stopBtn}</>]
    : mode.t === "put" && now
      ? ["どこに おく？", `${placeName(now)}の すきな所を| 押してね`, <><Btn main aria-disabled={!ghostOk || undefined} onClick={() => place(now, mode.x, mode.y, mode.f)}>ここに おく</Btn>{flipBtn}{stopBtn}</>]
      : picked && now
        ? ["えらんだ もの", "引っぱるか、|おきたい所を| 押すと 動くよ", <>{flipBtn}<Btn onClick={() => putAway(now)}>しまう</Btn><Btn main onClick={done}>できた</Btn></>]
        : [`かざった もの ${room.items.length}`, undo ? "まえの かざり方に| もどせるよ" : room.items.length ? "かざった ものを 押すと、|動かしたり| しまったり| できるよ" : "「もっている」ものを| 押して、|おへやに かざろう！", undo && <Btn onClick={back}>もとに もどす</Btn>];
  const named = trying ?? (mode.t === "put" || picked ? now : undefined);

  return (
    <section
      className="hm-sec hs-ro"
      aria-labelledby="hs-ro-h"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || preview || mode.t === "idle") return;
        e.preventDefault();
        byKey.current = true;
        done();
      }}
    >
      <div className="hm-wrap">
        <h2 id="hs-ro-h" className="hm-h2 px-title">
          しろのおへや
        </h2>
        <p className="hm-lead">
          <span className="keep">しろの おへやを、</span>
          <span className="keep">すきなように かざろう。</span>
          <span className="keep">家具は「夢中コイン」で 買えるよ。</span>
        </p>

        <div className="hs-ro-game" onClickCapture={(e) => void (byKey.current = e.detail === 0)}>
          <div className="hs-ro-left">
            <div className="hs-ro-house">
              <svg className="hs-ro-roof" viewBox="0 0 106 14" shapeRendering="crispEdges" aria-hidden="true">
                <PathList paths={D.ROOF} />
              </svg>
              <div ref={roomRef} className={`hs-ro-room is-${mode.t}${lift ? " is-lift" : ""}`} role="group" tabIndex={-1} aria-label={`しろの おへや（かざったもの ${room.items.length}）`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                <svg className="hs-ro-bg" viewBox={`0 0 ${W} ${H}`} shapeRendering="crispEdges" aria-hidden="true">
                  <PathList paths={D.baseOf(trying?.kind === "paper" ? trying.id : room.wall, trying?.kind === "ground" ? trying.id : room.floor, time)} />
                </svg>
                {time.snow && <span className="hs-ro-snow" aria-hidden="true" />}
                {zone && <span className={zone.kind === "wall" ? "hs-ro-zone is-wall" : "hs-ro-zone"} aria-hidden="true" />}
                {foot && <span className={foot.ok ? "hs-ro-foot" : "hs-ro-foot is-ng"} style={vars({ "--l": foot.x * CELL, "--t": foot.y * CELL, "--w": foot.g.w * CELL, "--h": foot.g.h * CELL })} aria-hidden="true" />}
                {GOODS.flatMap((g) => {
                  const p = room.items.find((q) => q.id === g.id);
                  const up = lift?.id === g.id ? lift : null;
                  return p ? [thing(g, { ...p, ...(up && { x: up.x, y: up.y }) }, up ? 60 : D.depthOf(g, p.y), up ? (up.ok ? " is-up" : " is-up is-ng") : "", p)] : [];
                })}
                <div className={`hs-ro-kid is-${asleep ? "sleep" : kid.act}${k.sit ? " is-low" : ""}`} style={vars({ "--x": k.l, "--y": k.t, "--f": k.f }, k.z)} aria-hidden="true">
                  <span key={say.hop ? say.n : 0} className={say.hop ? "hs-ro-hop is-hop" : "hs-ro-hop"}>
                    <span className="hs-ro-body">
                      <DressedShiro size={60} />
                      {face !== "wink" && face !== "sun" && <svg className="hs-ro-blink" viewBox="0 0 18 18" shapeRendering="crispEdges"><PathList paths={SLEEP} /></svg>}
                    </span>
                  </span>
                </div>
                {time.night && <span className="hs-ro-dark" style={{ background: lamp ? `radial-gradient(circle at calc(${lamp[0]} * var(--u)) calc(${lamp[1]} * var(--u)), ${DARK[0]} calc(2 * var(--u)), ${DARK[1]} calc(22 * var(--u)), ${DARK[2]} calc(58 * var(--u)))` : DARK[2] }} aria-hidden="true" />}
                {ghost && thing(ghost.g, ghost, 61, ` is-ghost${trying ? " is-try" : ghostOk ? "" : " is-ng"}`)}
                {(snore || say.text) && <span key={snore ? "z" : say.n} className={snore ? "hs-ro-say is-z" : "hs-ro-say"} style={vars({ "--p": limit(k.l / 86, 0, 1), "--y": k.t })} aria-hidden="true">{snore ? "Zzz…" : say.text}</span>}
                {flash > 0 && <span key={`f${flash}`} className="hs-ro-flash" aria-hidden="true" />}
              </div>
            </div>
            <p id="hs-ro-help" className="sr-only">矢印キーで 動かす、Enter で えらぶ・おく、F で むきを かえる、Delete で しまう、Escape で やめる</p>
            <div ref={dlgRef} className={`hs-ro-dlg is-${trying ? "shop" : named ? "edit" : "idle"}`}>
              <p className="hs-ro-tag">{tag}</p>
              <p className="hs-ro-t">
                {named && <Keep text={named.name} />}
                <small><Keep text={text} /></small>
              </p>
              {btns && <div className="hs-ro-row">{btns}</div>}
              {note.text && <p key={note.n} className="hs-ro-warn">{note.text}</p>}
            </div>
          </div>

          <div className="hs-ro-shop">
            <div className="hs-ro-head">
              <p className="hs-ro-coins">
                <CoinIcon size={33} />
                <span>夢中コイン</span> <b key={coins}>{coins}</b>
              </p>
              <p className="hs-ro-sum">{`あつめたもの ${got} / ${goods.length}${got === goods.length ? "　ぜんぶ そろった！" : ""}`}</p>
            </div>
            <div className="hs-ro-tabs" role="group" aria-label="ものの しゅるい">
              {CATS.map(([id, name, icon]) => {
                const g = goodsOf(icon);
                const open = () => {
                  primeAudio();
                  setCat(id);
                  tones([0], "pop", 0.25);
                };
                // かざっていない物がある印
                const dot = GOODS.some((x) => x.cat === id && x.w > 0 && owns(room, x) && !room.items.some((p) => p.id === x.id));
                return (
                  <button key={id} type="button" className="hs-ro-tab" aria-pressed={cat === id} onClick={open}>
                    {g && <Thumb g={g} size={26} />}
                    {name}
                    {dot && <i className="hs-ro-dot"><span className="sr-only">（かざっていない ものが あります）</span></i>}
                  </button>
                );
              })}
            </div>
            <ul key={cat} ref={listRef} className="hs-ro-list" aria-label={`${CATS.find((c) => c[0] === cat)?.[1]}の 一覧`}>
              {GOODS.filter((g) => g.cat === cat).map(card)}
            </ul>
          </div>

          <div className="hs-ro-under">
            <div className="hs-ro-acts">
              <Btn aria-disabled={!room.items.length || undefined} onClick={clear}><Keep text="ぜんぶ|片づける" /></Btn>
              <Btn onClick={auto}><span>おまかせ<small>もっているものから</small></span></Btn>
              <Btn ref={saveRef} aria-busy={busy} onClick={() => void shoot()}><Keep text={busy ? "とって|います…" : "写真を|とる"} /></Btn>
            </div>
            <p className="hs-ro-said" aria-live="polite">{said}</p>
          </div>
        </div>

        <div className="hs-ro-bar">
          <SoundSwitch />
        </div>
        <p className="sr-only" aria-live="polite">{msg}</p>

        {preview && (
          <div className="hs-ro-preview" role="dialog" aria-modal="true" aria-label="保存する写真" onKeyDown={onPreviewKey}>
            <div className="hs-ro-preview-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
              <img src={preview} alt={`しろのおへやの写真（かざったもの ${room.items.length}）`} />
              <p><Keep text="画像を長押しして、|「写真に保存」などを選んでください。" /></p>
              <Btn main autoFocus onClick={closePreview}>とじる</Btn>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
