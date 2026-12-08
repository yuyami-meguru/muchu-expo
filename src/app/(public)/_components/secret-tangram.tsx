"use client";

/*
 * 白紙タングラム（ひみつのホーム）。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 1 まいの 白い 紙から 切った 7 まい（大きい さんかく 2・中くらいの さんかく・しかく・ななめの しかく・小さい さんかく 2）を
 * バンダナの 色に ぬって、灰色の かげと ぴったり 同じ かたちに ならべる。紙・かげ（30）・調べ方は secret-tangram-data.ts
 * - 紙を ひっぱると うごく。おすと 45 度 まわる。［うらがえす］は ななめの しかく（水色）だけ。はなすと 角が 近くの 角に 吸いつく
 *   （かげの 角・こたえの 角・ほかの 紙の 角。√2 の ずれが あっても、こたえの 場所へ ぴったり 行ける）
 * - キーボード：Tab で 紙を えらぶ・矢印で 0.5 u（Shift で 0.125 u）・R か Enter で まわす・F で うらがえす
 * - できた：紙が 1 まいずつ はずんで（音が オンなら ド〜シ と 高い ド）、きらきらと かげの 名前。［つぎへ］［もういちど］
 * - ［ヒント］：まだ うまっていない 場所を 1 つ、紙の 色の 点線で（1 回の あいだに 3 回まで。使うと「ヒントなし」には ならない）
 * - ほうび：ヒントなしで はじめて できた かげごとに addCoins(1)（ぜんぶで 30 まで。記録の coinN）。けっかの札が 出て 0.8 秒後
 *   （それより 早く ほかへ・ページを とじるなら そのとき）に、この ページで はじめての「できた」なら track("tangram")、さいごの「しろ」なら unlock("tangram")
 * - 記録は その端末だけ（localStorage の muchu-tangram。{ v: 1, solved: できた id, clean: ヒントなしで できた id, last: さいごに ひらいた id, coinN }）。
 *   読めない・書けない ブラウザでも あそべる。とちゅうの ならびは、この 画面の あいだ かげごとに のこる
 * - 「じゆうに つくる」：かげ なしで ならべて、［しゃしんに する］で PNG（スマホは 共有 → だめなら 長押しの 画像、パソコンは ファイル）
 * - 指で 引いても ページが うごかないのは、紙の 上から 引いた ときだけ。はじめは 箱だけ（紙は、章が 近づいてから）。
 *   うごきは CSS だけ（rAF なし）。白紙の 演出が はじまったら、できたの 音を とめる
 * - 確かめる用（手元の 画面だけ）：window.__muchuTangram（peek・open・place・solve・slots・xy・hint）
 */
import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { cornersOf, FIG_IDS, FIGS, figOf, GROUPS, hintOf, HOME, inConvex, KINDS, LAST_ID, localOf, offsOf, onTable, samePlace, snap, solved, TABLE, vertsOf, type Fig, type Pose, type Pt } from "./secret-tangram-data";
import { makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-tangram.css";

const DEV = process.env.NODE_ENV !== "production";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は 高さ（ド＝0）、gap 秒ずつ、at 秒 あとから */
const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0, bus?: Bus | null) => getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap));

const NAVY = "#1f2547";
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫"] as const;
const SHAPE = ["大きい さんかく", "大きい さんかく", "中くらいの さんかく", "しかく", "ななめの しかく", "小さい さんかく", "小さい さんかく"] as const;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const pieceName = (i: number) => `${COLOR[i]}の ${SHAPE[i]}`;
const FREE = "free";
const ORDER = [...FIG_IDS, FREE];
const PARA = 4;
const HINTS = 3;
const COIN_MAX = 30;
const { w: W, h: H, zone: ZONE } = TABLE;
/** ミリ秒：できた から けっかの札まで・おねがいまで・札の ボタンを 押せるまで */
const T = { show: 1250, pay: 800, arm: 500 };
const fx = (v: number) => v.toFixed(4);
const ptsOf = (P: readonly Pt[]) => P.map(([x, y]) => `${fx(x)},${fx(y)}`).join(" ");
const POINTS = Array.from({ length: 7 }, (_, i) => ptsOf(localOf(i)));
const pathOf = (rings: readonly Pt[][]) => rings.map((R) => `M${R.map(([x, y]) => `${fx(x)} ${fx(y)}`).join("L")}Z`).join("");
const turnOf = (spin: number, f: number): CSSProperties => ({ transform: `rotate(${spin * 45}deg) scale(${f ? -1 : 1}, 1)` });
/** この ページで もう おねがいを 数えたか（1 回だけ） */
let tracked = false;

/* ───── その端末だけの 記録（localStorage の muchu-tangram） ───── */

const KEY = "muchu-tangram";
type Rec = { v: 1; solved: string[]; clean: string[]; last: string; coinN: number };
const NO_REC: Rec = { v: 1, solved: [], clean: [], last: "", coinN: 0 };
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const ids = (x: unknown) => (Array.isArray(x) ? FIG_IDS.filter((id) => x.includes(id)) : []);
    const n = o.coinN;
    return { v: 1, solved: ids(o.solved), clean: ids(o.clean), last: typeof o.last === "string" && ORDER.includes(o.last) ? o.last : "", coinN: typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(COIN_MAX, n) : 0 };
  } catch {
    return NO_REC;
  }
}
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const getRec = () => (recNow ??= readRec());
function saveRec(p: Partial<Rec>) {
  recNow = { ...getRec(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(recNow));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── かげの 形（台の 上。ひらいた かげだけ 作って おぼえる） ───── */

type Geo = ReturnType<typeof onTable> & { fig: Fig; d: string; box: readonly [number, number, number, number] };
const GEO = new Map<string, Geo>();
function geoOf(id: string): Geo | null {
  const fig = figOf(id);
  if (!fig) return null;
  let g = GEO.get(id);
  if (!g) {
    const t = onTable(fig);
    const all = t.rings.flat();
    const box = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))] as const;
    GEO.set(id, (g = { ...t, fig, d: pathOf(t.rings), box }));
  }
  return g;
}
const THUMB = new Map<string, string>();
const thumbOf = (f: Fig) => THUMB.get(f.id) ?? (THUMB.set(f.id, pathOf(f.rings)), pathOf(f.rings));
const numOf = (id: string) => FIG_IDS.indexOf(id) + 1;
function segDist(x: number, y: number, [ax, ay]: Pt, [bx, by]: Pt) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
/** 紙が 台から はみださないように（重心を よせる） */
function clamp(i: number, p: Pose): Pose {
  const off = offsOf(i, p.k, p.f);
  const xs = off.map((q) => q[0]);
  const ys = off.map((q) => q[1]);
  return { ...p, x: Math.min(W - 0.08 - Math.max(...xs), Math.max(0.08 - Math.min(...xs), p.x)), y: Math.min(H - 0.08 - Math.max(...ys), Math.max(0.08 - Math.min(...ys), p.y)) };
}
/** ヒントの 点線の 色（同じ 形の 紙が 2 まい ある ときは、まだ どこにも あっていない ほう） */
function hintColor(geo: Geo, j: number, poses: readonly Pose[]) {
  const s = geo.slots[j];
  const fits = (i: number) => geo.slots.some((q) => KINDS[q.i] === KINDS[i] && samePlace(vertsOf(i, poses[i]), vertsOf(q.i, q)));
  const i = KINDS.findIndex((t, k) => t === KINDS[s.i] && !fits(k));
  return i < 0 ? s.i : i;
}

/* ───── 遊びの 中身 ───── */

type Phase = "play" | "clear" | "done";
type Result = { id: string; name: string; first: boolean; clean: boolean; coins: number };
type Work = { poses: Pose[]; spin: number[]; hints: number; hint: number; done: boolean };
type Snap = { id: string; poses: readonly Pose[]; spin: readonly number[]; hints: number; hint: number; phase: Phase; res: Result | null; armed: boolean; ready: boolean; list: boolean; said: string; lift: number; moved: boolean; busy: boolean; preview: string | null };

function createGame() {
  const subs = new Set<() => void>();
  const work = new Map<string, Work>();
  const owe = { track: false, unlock: false };
  let [showT, payT, armT] = [0, 0, 0];
  let bus: Bus | null = null;

  /** まわした 数（見た目の 角度。まえの 数から 前へ すすめて、ぐるっと もどらないように） */
  const spinTo = (poses: readonly Pose[], old?: readonly number[]) => poses.map((p, i) => (old ? old[i] + ((p.k - old[i]) & 7) : p.k));
  function snapOf(id: string, again: boolean, prev?: Snap): Snap {
    let w = work.get(id);
    if (!w || w.done || again) work.set(id, (w = { poses: HOME.slice(), spin: spinTo(HOME, w?.spin ?? prev?.spin), hints: 0, hint: -1, done: false }));
    return { id, poses: w.poses, spin: w.spin, hints: w.hints, hint: w.hint, phase: "play", res: null, armed: false, ready: prev?.ready ?? false, list: false, said: prev?.said ?? "", lift: -1, moved: w.poses.some((p, i) => p !== HOME[i]), busy: false, preview: prev?.preview ?? null };
  }
  let snap0 = snapOf(typeof window === "undefined" ? FIG_IDS[0] : getRec().last || FIG_IDS[0], false);
  const set = (p: Partial<Snap>) => {
    snap0 = { ...snap0, ...p };
    const w = work.get(snap0.id);
    if (w) Object.assign(w, { poses: snap0.poses, spin: snap0.spin, hints: snap0.hints, hint: snap0.hint });
    for (const f of subs) f();
  };
  const say = (t: string) => set({ said: snap0.said === t ? `${t} ` : t });
  const geo = () => geoOf(snap0.id);
  const magnets = (i: number, poses: readonly Pose[]) => [...(geo()?.magnets ?? []), ...cornersOf(poses, i)];

  /** 紙 i を おく（吸いつき：need 個の 角が r の 中で あう 場所へ）→ できたか 調べる。吸いついたら true */
  function put(i: number, p: Pose, r: number, need: number, spin?: readonly number[]) {
    const poses = snap0.poses.slice();
    const q = snap(i, p, magnets(i, poses), r, need);
    poses[i] = clamp(i, q ?? p);
    const g = geo();
    // ヒントの 場所が うまったら、点線は けす
    const h = g && snap0.hint >= 0 ? hintOf(g.slots, poses) : null;
    set({ poses, spin: spin ?? snap0.spin, lift: -1, moved: true, hint: h && h.slot === snap0.hint ? snap0.hint : -1 });
    if (g && solved(g.rings, poses)) clearNow();
    return !!q;
  }
  function turn(i: number, byKey: boolean) {
    if (snap0.phase !== "play") return;
    const p = snap0.poses[i];
    const spin = snap0.spin.slice();
    spin[i]++;
    ring("pop", 0.18, [spin[i] % 2 ? 12 : 14]);
    // おき場では 吸いつかない（となりの 紙に ひっぱられて、とばないように）
    put(i, { ...p, k: (p.k + 1) & 7 }, p.y < ZONE ? 0.3 : 0, 2, spin);
    if (byKey) say(`${pieceName(i)}を まわした（${nb(snap0.poses[i].k * 45, "度")}）。`);
  }
  function flip(i: number, byKey: boolean) {
    if (snap0.phase !== "play") return;
    if (i !== PARA) return say("うらがえせるのは、水色の ななめの しかく だけ。");
    const p = snap0.poses[i];
    ring("swish", 0.22, [5]);
    put(i, { ...p, f: p.f ? 0 : 1 }, p.y < ZONE ? 0.3 : 0, 2);
    if (byKey) say("ななめの しかくを うらがえした。");
  }
  function finishClear() {
    window.clearTimeout(showT);
    set({ phase: "done", armed: false });
    payT = window.setTimeout(payOut, T.pay);
    armT = window.setTimeout(() => set({ armed: true }), T.arm);
  }
  /** できた：記録と コインは すぐ。けっかの札は 少しあと（はずむ・きらきら）、おねがい・ひみつは その 0.8 秒後 */
  function clearNow() {
    const g = geo();
    if (!g || snap0.phase !== "play") return;
    const [rec, id] = [getRec(), snap0.id];
    const first = !rec.solved.includes(id);
    const clean = snap0.hints === 0;
    const coin = clean && !rec.clean.includes(id) && rec.coinN < COIN_MAX;
    saveRec({ solved: first ? [...rec.solved, id] : rec.solved, clean: clean && !rec.clean.includes(id) ? [...rec.clean, id] : rec.clean, coinN: rec.coinN + (coin ? 1 : 0) });
    if (coin) addCoins(1);
    const w = work.get(id);
    if (w) w.done = true;
    [owe.track, owe.unlock] = [!tracked, id === LAST_ID];
    tracked = true;
    bus?.stop();
    bus = getSaved().sound ? makeBus() : null;
    // 紙ごとに ド〜シ、さいごに 高い ド（ピンク）と 和音
    ring("box", 0.4, SCALE.slice(0, 7), 0.11, 0.05, bus);
    ring("bell", 0.32, [12, 16, 19], 0, 0.9, bus);
    set({ phase: "clear", res: { id, name: g.fig.name, first, clean, coins: coin ? 1 : 0 }, hint: -1, lift: -1, said: `できた！「${g.fig.name}」` });
    window.clearTimeout(showT);
    showT = window.setTimeout(finishClear, calm() ? 150 : T.show);
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("tangram");
    if (owe.unlock) unlock("tangram");
    owe.track = owe.unlock = false;
  }
  function stopAll() {
    if (snap0.phase === "clear") finishClear();
    payOut();
    [showT, payT, armT].forEach(window.clearTimeout);
    bus?.stop();
    bus = null;
  }
  function open(id: string, again = false) {
    if (!ORDER.includes(id)) return;
    stopAll();
    set(snapOf(id, again, snap0));
    saveRec({ last: id });
  }

  /** しゃしん（じゆうに つくる）：紙の まわりだけを、白い 紙の 上に */
  async function photo() {
    if (snap0.busy) return;
    set({ busy: true });
    try {
      // 台の 上の 紙だけ（ぜんぶ おき場なら、ぜんぶ）
      const up = snap0.poses.some((p) => p.y < ZONE);
      const list = snap0.poses.map((p, i) => [i, p] as const).filter(([, p]) => !up || p.y < ZONE);
      const polys = list.map(([i, p]) => vertsOf(i, p));
      const all = polys.flat();
      const [x0, y0] = [Math.min(...all.map((p) => p[0])) - 0.6, Math.min(...all.map((p) => p[1])) - 0.6];
      const [x1, y1] = [Math.max(...all.map((p) => p[0])) + 0.6, Math.max(...all.map((p) => p[1])) + 1];
      const s = 72;
      const cv = document.createElement("canvas");
      [cv.width, cv.height] = [Math.round((x1 - x0) * s), Math.round((y1 - y0) * s)];
      const c = cv.getContext("2d");
      if (!c) throw new Error("no canvas");
      c.fillStyle = "#fbfaf6";
      c.fillRect(0, 0, cv.width, cv.height);
      Object.assign(c, { lineJoin: "round", lineWidth: 4, strokeStyle: NAVY });
      polys.forEach((P, j) => {
        c.beginPath();
        P.forEach(([x, y], k) => (k ? c.lineTo((x - x0) * s, (y - y0) * s) : c.moveTo((x - x0) * s, (y - y0) * s)));
        c.closePath();
        c.fillStyle = DYES[list[j][0]];
        c.fill();
        c.stroke();
      });
      const font = getComputedStyle(document.getElementById("hs-tn-h") ?? document.body).fontFamily || "sans-serif";
      Object.assign(c, { font: `22px ${font}`, fillStyle: "#434a74", textAlign: "right", textBaseline: "bottom" });
      c.fillText("白紙タングラム", cv.width - 14, cv.height - 10);
      const blob = await new Promise<Blob>((ok, ng) => cv.toBlob((b) => (b ? ok(b) : ng(new Error("blob"))), "image/png"));
      const name = "muchu-tangram.png";
      const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      ring("swish", 0.3, [12]);
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "白紙タングラム" });
          return say("しゃしんを、共有の 画面に 出しました。");
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      if (touch) {
        set({ preview: url });
        return say("しゃしんを 出しました。長押しして 保存してください。");
      }
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.3, [0, 7, 12], 0.08);
      say(`しゃしんを 保存しました（${name}）。`);
    } catch {
      say("保存できませんでした。もう一度 押してみてください。");
    } finally {
      set({ busy: false });
    }
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap0,
    attach() {
      window.addEventListener("pagehide", payOut);
      // 白紙の 演出が はじまったら、できたの 音を とめて、けっかへ
      const off = on((e) => {
        if (e.type !== "play") return;
        bus?.stop();
        bus = null;
        if (snap0.phase === "clear") finishClear();
      });
      return () => {
        stopAll();
        off();
        window.removeEventListener("pagehide", payOut);
      };
    },
    near: () => void (!snap0.ready && set({ ready: true })),
    open,
    step: (d: number) => open(ORDER[(ORDER.indexOf(snap0.id) + d + ORDER.length) % ORDER.length]),
    /** つぎへ：さいごの つぎは じゆうに つくる、その つぎは まだ できていない いちばん 前の かげ */
    next() {
      const rec = getRec();
      open(snap0.id === FREE ? (FIG_IDS.find((id) => !rec.solved.includes(id)) ?? FIG_IDS[0]) : ORDER[ORDER.indexOf(snap0.id) + 1]);
    },
    list: (v: boolean) => set({ list: v }),
    /** 押した 所の 紙（上の 紙から。なければ r の 中で いちばん 近い 紙）。なければ −1 */
    hit(x: number, y: number, r: number) {
      if (snap0.phase !== "play" || !snap0.ready || snap0.list) return -1;
      const polys = snap0.poses.map((p, i) => vertsOf(i, p));
      for (let i = 6; i >= 0; i--) if (inConvex(polys[i], x, y)) return i;
      let [best, bd] = [-1, r];
      for (let i = 6; i >= 0; i--) {
        const P = polys[i];
        const d = Math.min(...P.map((a, k) => segDist(x, y, a, P[(k + 1) % P.length])));
        if (d < bd) [best, bd] = [i, d];
      }
      return best;
    },
    lift(i: number) {
      set({ lift: i });
      ring("pop", 0.22, [7]);
    },
    move(i: number, x: number, y: number) {
      const poses = snap0.poses.slice();
      poses[i] = clamp(i, { ...poses[i], x, y });
      set({ poses });
    },
    drop(i: number) {
      if (put(i, snap0.poses[i], 0.5, 1)) ring("chip", 0.2, [SCALE[i]]);
      else ring("pluck", 0.14, [-5]);
    },
    nudge(i: number, dx: number, dy: number, fine: boolean) {
      if (snap0.phase !== "play") return;
      const p = snap0.poses[i];
      if (put(i, { ...p, x: p.x + dx, y: p.y + dy }, fine ? 0.06 : 0.36, 2)) ring("chip", 0.16, [SCALE[i]]);
    },
    turn,
    flip,
    hint() {
      const g = geo();
      if (!g || snap0.phase !== "play" || snap0.hints >= HINTS) return;
      const h = hintOf(g.slots, snap0.poses);
      if (!h) return;
      ring("swish", 0.2, [0]);
      set({ hint: h.slot, hints: snap0.hints + 1 });
      say(`ヒント：${pieceName(hintColor(g, h.slot, snap0.poses))}の 場所を 点線で 出したよ（のこり ${nb(HINTS - snap0.hints, "回")}）。`);
    },
    reset() {
      if (snap0.phase !== "play") return;
      ring("swish", 0.16, [0]);
      set({ poses: HOME.slice(), spin: spinTo(HOME, snap0.spin), hint: -1, moved: false });
      say(snap0.id === FREE ? "紙を おき場に かたづけたよ。" : "紙を おき場に もどしたよ。");
    },
    photo,
    closePreview() {
      if (snap0.preview) URL.revokeObjectURL(snap0.preview);
      set({ preview: null });
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => {
            const g = geo();
            return { ...snap0, rec: getRec(), owe: { ...owe }, tracked, solvedNow: !!g && solved(g.rings, snap0.poses) };
          },
          /** 紙 i を こたえの 場所へ */
          place(i: number) {
            const g = geo();
            const s = g?.slots.find((q) => q.i === i);
            if (!s || snap0.phase !== "play") return false;
            const spin = snap0.spin.slice();
            spin[i] += (s.k - snap0.poses[i].k) & 7;
            put(i, { k: s.k, f: s.f, x: s.x, y: s.y }, 0.01, 1, spin);
            return true;
          },
          /** こたえ（紙・向き・重心） */
          slots: () => geo()?.slots ?? [],
          /** 紙 i（slot なら こたえの 場所）の まん中の 画面の 座標（本物の 指・マウスで 引く 用） */
          xy(i: number, slot = false) {
            const p = slot ? geo()?.slots.find((q) => q.i === i) : snap0.poses[i];
            const r = document.querySelector(".hs-tn-svg")?.getBoundingClientRect();
            return p && r ? [r.left + (p.x / W) * r.width, r.top + (p.y / H) * r.height] : null;
          },
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

const ARROWS: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };
/** きらきら（かげの 箱の 中の 場所 0〜1・色） */
const SPARKS = [[0.02, 0.1, 7], [0.5, -0.1, 2], [0.98, 0.08, 4], [1.06, 0.55, 0], [0.92, 1.04, 6], [0.4, 1.08, 3], [-0.06, 0.7, 5], [0.62, 0.42, 1]] as const;
const STAR = "M0 -0.34L0.09 -0.09L0.34 0L0.09 0.09L0 0.34L-0.09 0.09L-0.34 0L-0.09 -0.09Z";

export function SecretTangram() {
  const rec = useRec();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);
  const photoRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ pid: number; i: number; sx: number; sy: number; gx: number; gy: number; moved: boolean } | null>(null);
  const geo = geoOf(g.id);
  const fig = geo?.fig;
  const free = g.id === FREE;
  const known = !!fig && rec.solved.includes(fig.id);

  useEffect(() => {
    const [box, svg] = [boxRef.current, svgRef.current];
    if (!box || !svg) return;
    const detach = game.attach();
    // 章が 近づいたら（手が あいたときに）紙を 出す
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : setTimeout(game.near, 60));
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => es[es.length - 1].isIntersecting && soon(), { rootMargin: "600px 0px" });
    io?.observe(box);
    if (!io) game.near();
    // 紙の 上から 指で 引いたときだけ、ページを うごかさない（あいている 所からは、うごく）
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      const r = svg.getBoundingClientRect();
      if (e.touches.length === 1 && game.hit(((t.clientX - r.left) / r.width) * W, ((t.clientY - r.top) / r.height) * H, 0.3) >= 0) e.preventDefault();
    };
    svg.addEventListener("touchstart", onTouch, { passive: false });
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuTangram = { ...game.dev, open: game.open, hint: game.hint, solve: (n = 7) => (Array.from({ length: n }, (_, i) => game.dev?.place(i)), game.get().phase) };
    return () => {
      io?.disconnect();
      svg.removeEventListener("touchstart", onTouch);
      if (DEV) delete wnd.__muchuTangram;
      detach();
    };
  }, [game]);

  // けっかの札が 出たら、見える 所へ（キーボードで あそんでいた 人には［つぎへ］を えらんでおく）
  useEffect(() => {
    const el = resRef.current;
    if (g.phase !== "done" || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    const a = document.activeElement;
    if (!a || a === document.body || boxRef.current?.contains(a)) el.querySelector("button")?.focus({ preventScroll: true });
  }, [g.phase]);

  const toU = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current?.getBoundingClientRect();
    return r ? ([((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] as const) : ([0, 0] as const);
  };
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    const [x, y] = toU(e);
    const i = game.hit(x, y, e.pointerType === "mouse" ? 0.12 : 0.3);
    if (i < 0) return;
    primeAudio();
    const p = game.get().poses[i];
    drag.current = { pid: e.pointerId, i, sx: e.clientX, sy: e.clientY, gx: p.x - x, gy: p.y - y, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、台の 中なら うごかせる */
    }
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.pid !== e.pointerId) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 7) return;
      d.moved = true;
      game.lift(d.i);
    }
    const [x, y] = toU(e);
    game.move(d.i, x + d.gx, y + d.gy);
  };
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.pid !== e.pointerId) return;
    drag.current = null;
    if (d.moved) game.drop(d.i);
    else if (e.type === "pointerup") game.turn(d.i, false);
  };
  const onKey = (e: ReactKeyboardEvent<SVGGElement>, i: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d = ARROWS[e.key];
    const k = e.key.toLowerCase();
    if (!d && k !== "r" && k !== "f" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    primeAudio();
    if (d) game.nudge(i, d[0] * (e.shiftKey ? 0.125 : 0.5), d[1] * (e.shiftKey ? 0.125 : 0.5), e.shiftKey);
    else if (k === "f") game.flip(i, true);
    else game.turn(i, true);
  };
  /** かげを かえる（キーで えらんだら、ボタンが きえるので 名前を えらんでおく） */
  const pick = (f: () => void) => (e: { detail: number }) => {
    primeAudio();
    f();
    if (e.detail === 0 && game.get().phase === "play") nameRef.current?.focus();
  };
  const closePreview = () => {
    game.closePreview();
    photoRef.current?.focus();
  };

  const hint = geo && g.hint >= 0 ? geo.slots[g.hint] : null;
  const box = geo?.box;
  const lift = g.lift >= 0 ? g.poses[g.lift] : null;
  const title = free ? "じゆうに つくる" : `${numOf(g.id)}. ${known || g.phase !== "play" ? fig?.name : "？？？"}`;
  const mark = (id: string) => (rec.clean.includes(id) ? "★" : rec.solved.includes(id) ? "☆" : "");

  return (
    <section className="hm-sec hs-tn" aria-labelledby="hs-tn-h">
      <div className="hm-wrap">
        <h2 id="hs-tn-h" className="hm-h2 px-title">
          白紙<wbr />タングラム
        </h2>
        <p className="hm-lead">
          <span className="keep">{"7\u00a0まいの 紙で、"}</span>
          <span className="keep">{"いろんな かたちを つくろう。"}</span>
        </p>

        <div className="hs-tn-game">
          <div ref={boxRef} className="hs-tn-box">
            <div className="hs-tn-hud">
              <button type="button" className="hs-tn-nav" aria-label="まえの かげ" onClick={pick(() => game.step(-1))}><i aria-hidden="true" /></button>
              <button ref={nameRef} type="button" className="hs-tn-name" aria-expanded={g.list} onClick={() => game.list(!g.list)}>
                <b>{title}</b>
                <small>
                  <span aria-hidden="true">{`${free ? "かげ なし" : rec.clean.includes(g.id) ? "★ ヒントなしで できた" : known ? "☆ できた" : "未取組"} ・ えらぶ ▾`}</span>
                  <span className="sr-only">{`${free ? "" : rec.clean.includes(g.id) ? "ヒントなしで できた。" : known ? "できた。" : "未取組。"}かげを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-tn-nav is-next" aria-label="つぎの かげ" onClick={pick(() => game.step(1))}><i aria-hidden="true" /></button>
            </div>
            {g.list && (
              <div className="hs-tn-list">
                <button type="button" className="hs-tn-free" aria-pressed={free} onClick={pick(() => game.open(FREE))}>
                  <b>じゆうに つくる</b>
                  <small>かげ なしで ならべて、しゃしんに</small>
                </button>
                {GROUPS.map((name, gi) => {
                  const list = FIGS.filter((f) => f.g === gi);
                  return (
                    <div key={name} className="hs-tn-grp" role="group" aria-labelledby={`hs-tn-g${gi}`}>
                      <p id={`hs-tn-g${gi}`} className="hs-tn-gh">
                        {name} <small>{`できた ${list.filter((f) => rec.solved.includes(f.id)).length} / ${list.length}`}</small>
                      </p>
                      <div className="hs-tn-ids">
                        {list.map((f) => {
                          const done = rec.solved.includes(f.id);
                          return (
                            <button key={f.id} type="button" className={done ? "is-done" : undefined} aria-pressed={f.id === g.id} aria-label={`${numOf(f.id)}. ${done ? f.name : "？？？"}、${rec.clean.includes(f.id) ? "ヒントなしで できた" : done ? "できた" : "未取組"}`} onClick={pick(() => game.open(f.id))}>
                              <svg viewBox={`-0.3 -0.3 ${f.w + 0.6} ${f.h + 0.6}`} aria-hidden="true">
                                <path d={thumbOf(f)} fillRule="evenodd" />
                              </svg>
                              <small aria-hidden="true">
                                {numOf(f.id)}
                                <em>{mark(f.id)}</em>
                              </small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="hs-tn-stage" hidden={g.list}>
              <svg
                ref={svgRef}
                className={`hs-tn-svg is-${g.phase}`}
                viewBox={`0 0 ${W} ${H}`}
                role="group"
                aria-label={`タングラムの 台。${free ? "かげ なしで じゆうに ならべる" : `かげ「${known ? fig?.name : "なにかな？"}」`}。紙は Tab で えらび、矢印キーで うごかす、R で まわす、F で うらがえす`}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
              >
                <rect className="hs-tn-tray" x="0.12" y={ZONE + 0.12} width={W - 0.24} height={H - ZONE - 0.24} rx="0.25" />
                {geo && <path className="hs-tn-sil" d={geo.d} fillRule="evenodd" />}
                {geo && hint && <polygon className="hs-tn-hint" points={ptsOf(vertsOf(hint.i, hint))} style={{ "--c": DYES[hintColor(geo, g.hint, g.poses)] } as CSSProperties} />}
                {g.ready &&
                  g.poses.map((p, i) => (
                    <g
                      key={i}
                      className={`hs-tn-p${g.lift === i ? " is-held" : ""}`}
                      transform={`translate(${fx(p.x)} ${fx(p.y)})`}
                      tabIndex={0}
                      role="button"
                      aria-label={`${pieceName(i)}（${p.y > ZONE ? "おき場" : "台の 上"}）`}
                      style={{ "--c": DYES[i], "--d": `${i * 0.11}s` } as CSSProperties}
                      onKeyDown={(e) => onKey(e, i)}
                    >
                      <g className="hs-tn-turn" style={turnOf(g.spin[i], p.f)}>
                        <polygon points={POINTS[i]} />
                      </g>
                    </g>
                  ))}
                {lift && (
                  <g aria-hidden="true" style={{ "--c": DYES[g.lift] } as CSSProperties}>
                    <g transform={`translate(${fx(lift.x + 0.08)} ${fx(lift.y + 0.12)})`}>
                      <polygon className="hs-tn-shadow" points={POINTS[g.lift]} style={turnOf(g.spin[g.lift], lift.f)} />
                    </g>
                    <g className="hs-tn-p is-lift" transform={`translate(${fx(lift.x)} ${fx(lift.y)})`}>
                      <polygon points={POINTS[g.lift]} style={turnOf(g.spin[g.lift], lift.f)} />
                    </g>
                  </g>
                )}
                {box &&
                  g.phase !== "play" &&
                  SPARKS.map(([sx, sy, c], k) => (
                    <path key={k} className="hs-tn-spark" d={STAR} transform={`translate(${fx(box[0] + sx * (box[2] - box[0]))} ${fx(box[1] + sy * (box[3] - box[1]))})`} style={{ "--c": DYES[c], "--d": `${0.78 + k * 0.06}s` } as CSSProperties} />
                  ))}
              </svg>
              {fig && g.phase !== "play" && (
                <p className="hs-tn-banner" aria-hidden="true">
                  <span>{fig.name}</span>
                </p>
              )}
              {g.ready && g.phase === "play" && !g.moved && g.id === FIG_IDS[0] && !rec.solved.length && <span className="hs-tn-tip" aria-hidden="true">紙を かげに ならべよう</span>}
            </div>
          </div>

          <Side game={game} phase={g.phase} res={g.res} armed={g.armed} free={free} hints={g.hints} busy={g.busy} moved={g.moved} resRef={resRef} photoRef={photoRef} nameRef={nameRef} />
        </div>
        <p className="sr-only" aria-live="polite">{g.said}</p>

        {g.preview && (
          <div className="hs-tn-preview" role="dialog" aria-modal="true" aria-label="保存する しゃしん" onKeyDown={(e) => (e.key === "Escape" ? closePreview() : e.key === "Tab" && e.preventDefault())}>
            <div className="hs-tn-preview-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL）なので、next/image は 使えない */}
              <img src={g.preview} alt="ならべた 紙の しゃしん" />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に保存」などを えらんでください。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

type SideProps = { game: Game; phase: Phase; res: Result | null; armed: boolean; free: boolean; hints: number; busy: boolean; moved: boolean; resRef: RefObject<HTMLDivElement | null>; photoRef: RefObject<HTMLButtonElement | null>; nameRef: RefObject<HTMLButtonElement | null> };
/** よこ（ボタン・けっか・ひとこと・音・キーの 案内）。紙を 引いている あいだは かきなおさない */
const Side = memo(function Side({ game, phase, res, armed, free, hints, busy, moved, resRef, photoRef, nameRef }: SideProps) {
  const press = (f: () => void) => () => {
    primeAudio();
    f();
  };
  /** けっかの札の ボタン（キーで 押したら、札が きえるので かげの 名前を えらんでおく） */
  const go = (f: () => void) => (e: { detail: number }) => {
    if (!armed) return;
    primeAudio();
    f();
    if (e.detail === 0) nameRef.current?.focus();
  };
  const live = phase === "play";
  const flipBtn = (
    <button type="button" className="hm-btn hs-tn-flip" aria-disabled={!live || undefined} onClick={press(() => game.flip(PARA, false))}>
      <svg className="hs-tn-pi" viewBox="-0.25 -0.25 2.5 1.5" aria-hidden="true">
        <polygon points="0,0 1,0 2,1 1,1" />
      </svg>
      うらがえす
    </button>
  );
  return (
    <div className="hs-tn-side">
      {phase === "done" && res ? (
        <div ref={resRef} className="hs-tn-res" role="group" aria-labelledby="hs-tn-res-t">
          <Pixels rows={SPRITES.shiro} size={44} className="hs-tn-shiro" />
          <p id="hs-tn-res-t" className="hs-tn-res-t px-title">
            <span className="keep">できた！</span> <span className="keep">{`「${res.name}」`}</span>
          </p>
          <p className="hs-tn-tags">
            {res.first && <em>はじめて できた！</em>}
            {res.clean && <em>ヒントなし！</em>}
            {res.coins > 0 && <span className="keep">{`コイン +${res.coins}`}</span>}
          </p>
          {res.id === LAST_ID && (
            <p className="hs-tn-aim">
              <span className="keep">しろの かたちまで、</span>
              <span className="keep">ぜんぶ できたね。</span>
            </p>
          )}
          <div className="hs-tn-res-b">
            <button type="button" className="hm-btn hm-btn--main" aria-disabled={!armed || undefined} onClick={go(game.next)}>
              つぎへ
            </button>
            <button type="button" className="hm-btn" aria-disabled={!armed || undefined} onClick={go(() => game.open(res.id, true))}>
              もういちど
            </button>
          </div>
        </div>
      ) : free ? (
        <div className="hs-tn-ctl">
          <button ref={photoRef} type="button" className="hm-btn hm-btn--main" aria-disabled={busy || undefined} onClick={press(() => void game.photo())}>
            しゃしんに する
          </button>
          {flipBtn}
          <button type="button" className="hm-btn" aria-disabled={!moved || undefined} onClick={press(game.reset)}>
            かたづける
          </button>
        </div>
      ) : (
        <div className="hs-tn-ctl">
          <button type="button" className="hm-btn" aria-disabled={!live || hints >= HINTS || undefined} onClick={press(game.hint)}>
            ヒント<small>{`のこり\u00a0${HINTS - hints}`}</small>
          </button>
          {flipBtn}
          <button type="button" className="hm-btn" aria-disabled={!live || !moved || undefined} onClick={press(game.reset)}>
            はじめから
          </button>
        </div>
      )}
      <p className="hs-tn-note">
        <span className="keep">紙を ひっぱって うごかす。</span>
        <span className="keep">おすと まわるよ。</span>{" "}
        {free ? (
          <span className="keep">すきな かたちを つくってね！</span>
        ) : (
          <>
            <span className="keep">{"7\u00a0まい ぜんぶで"}</span> <span className="keep">かげを うめよう！</span>
          </>
        )}
      </p>
      <SoundSwitch />
      <p className="hs-tn-keys">
        <span className="keep">キーボードでも</span> <span className="keep">あそべます</span>
        <span className="keep">（Tab で 紙を えらんで、</span>
        <span className="keep">矢印で うごかす、</span>
        <span className="keep">R で まわす、</span>
        <span className="keep">F で うらがえす）</span>
      </p>
    </div>
  );
});
