"use client";

/*
 * v0.41.0（2026-12-01 ユーザー「11 周目も足す」）：まちがいさがし（ひみつのホーム）。
 * ドット絵の 2 まい（もとの絵と、まちがいのある絵）を見くらべて、ちがう所を見つけて押す遊び。絵の表は secret-machigai-art.ts。
 * - 場面は 5 つ（茶屋・ステージ・大食堂・マルシェ・冬の夜）。まちがいは 3・3・4・4・5 こ。どの場面にも「しろ」がいる
 * - スマホは上と下、広い画面は左と右に 2 まい。はじめは 2 まいとも白紙（［はじめる］で絵があらわれて、時間を数え始める）
 * - どちらの絵を押してもよい。当たりは 2 まいとも丸（見つけた順に 8 色）とチャイム。はずれは押した所に小さな × とやわらかい音
 *   （罰は無し。ただ、はずれのあと少しのあいだは押せない＝むやみに押しまくるのを、少しだけ止める）
 * - 当たりの判定は、まちがいのマスの四角に余白をつける（指は 14px・マウスは 8px ぶん。せまい画面ほどマスでは多め）
 * - ［ヒント］：見つけていないまちがいの 1 つのあたりが、少しのあいだ光る（光のまん中は、わざと少しずらす）。文でも「絵の右上のあたり」と言う
 * - キーボード：絵の上で、矢印キーで枠を動かして（Shift で 1 マスずつ）、Enter かスペースで「ここ！」。枠は 2 まいの同じ所に出る
 * - ぜんぶ見つけたらクリア（時間を出す）。いちばんの時間を、場面ごとに、その端末の localStorage（muchu-machigai。{ v: 1, best: { 場面: 秒 } }）
 *   にだけ残す。読めない・書けないブラウザでも遊べる（記録が残らないだけ）
 * - クリアの画面が出てから：きょうのおねがい（track("machigai")）。5 つぜんぶクリアしたら、ひみつ「まちがいさがし名人」（unlock("machigai")）
 * - 音（［音を出す］の人だけ）：当たり＝8 色の音（見つけた数が上がるほど高く。ド・レ・ミ…）、はずれ＝やわらかい低い音、クリアのファンファーレ
 * - 絵は canvas に 1 マス＝1 点で描いて、CSS で大きくする（image-rendering: pixelated でくっきり）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { H, SCENES, W, geoOf, toRGBA, type Box, type SceneId } from "./secret-machigai-art";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-machigai.css";

/** 見つけた順の丸の色（バンダナの 8 色。ドレミファソラシドの順）と、その音 */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
/** キーボードの枠の大きさと、1 回に動くマス */
const FRAME = 8;
const STEP = 4;
/** はずれのあと、押せないあいだ（ミリ秒） */
const MISS_WAIT = 350;
/** ヒントが光っているあいだ（ミリ秒） */
const HINT_MS = 4000;

/* ───── いちばんの時間（localStorage の muchu-machigai） ───── */

const KEY = "muchu-machigai";
type Rec = { v: 1; best: Partial<Record<SceneId, number>> };
const EMPTY: Rec = { v: 1, best: {} };
let rec: Rec = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as { best?: Record<string, unknown> } | null;
    const best: Partial<Record<SceneId, number>> = {};
    for (const s of SCENES) {
      const n = v?.best?.[s.id];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) best[s.id] = n;
    }
    return { v: 1, best };
  } catch {
    return EMPTY;
  }
}
function getRec() {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    rec = load();
  }
  return rec;
}
function saveBest(id: SceneId, secs: number) {
  rec = { v: 1, best: { ...getRec().best, [id]: secs } };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      rec = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribe, getRec, () => EMPTY);

/* ───── 押したとき・タイマーの中だけで呼ぶ道具（時刻・乱数・画面の設定） ───── */

const now = () => performance.now();
const rand = () => Math.random();
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** キーボードで選んだか（:focus-visible を知らない古いブラウザでは false） */
const focusVisible = (el: Element) => {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
};

/** 絵を canvas に描く（1 マス＝1 点） */
function paint(cv: HTMLCanvasElement | null | undefined, g: Uint8Array) {
  const ctx = cv?.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(new ImageData(toRGBA(g), W, H), 0, 0);
}

/* ───── 形と文 ───── */

const centerOf = (b: Box) => ({ x: (b.x0 + b.x1 + 1) / 2, y: (b.y0 + b.y1 + 1) / 2 });
/** 丸の大きさ（マス）。小さなまちがいでも、見える大きさに */
const ringOf = (b: Box) => Math.max(9, Math.max(b.x1 - b.x0, b.y1 - b.y0) + 7);
/** 絵の中の場所を、ことばに（左上・上のまん中・右上…） */
function areaName(x: number, y: number) {
  const h = x < W / 3 ? "左" : x < (W * 2) / 3 ? "" : "右";
  const v = y < H / 3 ? "上" : y < (H * 2) / 3 ? "" : "下";
  if (h && v) return `${h}${v}`;
  if (h) return h;
  if (v) return `${v}のまん中`;
  return "まん中";
}
/** 秒を「42 秒」「2 分 5 秒」の文に */
const timeText = (s: number) => (s < 60 ? `${s}\u00a0秒` : `${Math.floor(s / 60)}\u00a0分 ${s % 60}\u00a0秒`);
/** 位置（マス）を、絵の幅・高さに対する割合に */
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

/** 時間（数を大きく） */
function Time({ s }: { s: number }) {
  if (s < 60)
    return (
      <>
        <b>{s}</b>
        {"\u00a0秒"}
      </>
    );
  return (
    <>
      <b>{Math.floor(s / 60)}</b>
      {"\u00a0分 "}
      <b>{s % 60}</b>
      {"\u00a0秒"}
    </>
  );
}

/* ───── 遊びの中身 ───── */

/** ready＝白紙（はじめる前）・play＝さがしている・clear＝ぜんぶ見つけた */
type Phase = "ready" | "play" | "clear";
/** はずれの ×（x・y はマス。pic は押した絵。2 は両方＝キーボード） */
type Mark = { id: number; pic: 0 | 1 | 2; x: number; y: number };
type Hint = { d: number; x: number; y: number; key: number };
type Clear = { secs: number; prev?: number; better: boolean; firstAll: boolean };
type Game = {
  scene: number;
  /** 場面をかえる・やり直すたびに増やす（前の回のタイマーが、新しい回を動かさないように） */
  round: number;
  phase: Phase;
  /** 見つけたまちがい（見つけた順） */
  found: readonly number[];
  hints: number;
  hint: Hint | null;
  marks: readonly Mark[];
  clear: Clear | null;
};
const fresh = (scene: number, round: number): Game => ({ scene, round, phase: "ready", found: [], hints: 0, hint: null, marks: [], clear: null });

export function SecretMachigai() {
  const best = useRec().best;
  const [g, setG] = useState<Game>(() => fresh(0, 0));
  const [secs, setSecs] = useState(0);
  const [said, setSaid] = useState("");
  /** キーボードの枠（左上のマス）と、出すかどうか */
  const [cur, setCur] = useState({ x: 38, y: 24 });
  const [kbd, setKbd] = useState(false);
  /** タイマー・時計・押しはじめ（押したときと、タイマーの中だけで使う） */
  const bag = useRef<{ timers: number[]; tick: number; t0: number; missUntil: number; ids: number; down: { id: number; x: number; y: number } | null }>({
    timers: [],
    tick: 0,
    t0: -1,
    missUntil: 0,
    ids: 0,
    down: null,
  });
  const picRefs = useRef<(HTMLCanvasElement | null)[]>([null, null]);
  const thumbRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const matRef = useRef<HTMLDivElement>(null);
  const pairRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);

  const scene = SCENES[g.scene];
  const geo = geoOf(scene);
  const total = scene.diffs.length;

  // 一覧の小さな絵（はじめに 1 回）
  useEffect(() => {
    SCENES.forEach((s, i) => paint(thumbRefs.current[i], geoOf(s).base));
  }, []);
  // 2 まいの絵（場面がかわったとき）
  useEffect(() => {
    const gg = geoOf(SCENES[g.scene]);
    paint(picRefs.current[0], gg.base);
    paint(picRefs.current[1], gg.mod);
  }, [g.scene]);
  // おわるとき、タイマーを止める
  useEffect(() => {
    const b = bag.current;
    return () => {
      for (const t of b.timers) window.clearTimeout(t);
      window.clearInterval(b.tick);
    };
  }, []);

  const later = (ms: number, f: () => void) => {
    bag.current.timers.push(window.setTimeout(f, ms));
  };
  const stopClock = () => {
    window.clearInterval(bag.current.tick);
    bag.current.tick = 0;
  };

  /** 場面をえらぶ・やり直す（白紙にもどる）。キーボードで押したときは［はじめる］を選んでおく */
  const reset = (i: number, byKey: boolean, msg?: string) => {
    const b = bag.current;
    for (const t of b.timers) window.clearTimeout(t);
    b.timers = [];
    stopClock();
    b.t0 = -1;
    setSecs(0);
    setKbd(false);
    setG((c) => fresh(i, c.round + 1));
    const s = SCENES[i];
    setSaid(msg ?? `「${s.name}」。まちがいは ${s.diffs.length}\u00a0こ。［はじめる］を押すと、絵が出ます`);
    // ［はじめる］が画面の外なら、遊ぶ台の上（場面の名前）から見えるように（キーボードなら［はじめる］を選んでおく）
    later(30, () => {
      const r = startRef.current?.getBoundingClientRect();
      const m = matRef.current?.getBoundingClientRect();
      if ((r && (r.top < 80 || r.bottom > window.innerHeight - 80)) || (m && m.top < 60)) matRef.current?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
      if (byKey) startRef.current?.focus({ preventScroll: true });
    });
  };

  /** 一覧から場面をえらぶ（いま遊んでいる場面を押したときは、そのまま） */
  const pick = (i: number, byKey: boolean) => {
    if (i === g.scene && g.phase !== "clear") return;
    reset(i, byKey);
  };

  /** はじめる（白紙がめくれて、時間を数え始める） */
  const start = (byKey: boolean) => {
    if (g.phase !== "ready") return;
    primeAudio();
    if (getSaved().sound) playNote({ n: 0, kind: "swish", v: 0.32 });
    const b = bag.current;
    b.t0 = now();
    b.missUntil = 0;
    stopClock();
    setSecs(0);
    // 時計の表示は、この章が画面に見えているときだけ書きかえる（外にあるときに、描き直し続けない）
    b.tick = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      const sec = document.getElementById("hs-mc-h")?.closest("section")?.getBoundingClientRect();
      if (sec && (sec.bottom < 0 || sec.top > window.innerHeight)) return;
      setSecs(Math.floor((now() - b.t0) / 1000));
    }, 500);
    setG({ ...g, phase: "play" });
    setSaid(`さがしてね。まちがいは ${total}\u00a0こ`);
    if (byKey) {
      setKbd(true);
      later(30, () => pairRef.current?.focus());
    }
  };

  /** ぜんぶ見つけた（記録・音・知らせ。おねがいとひみつは、クリアの画面が出てから） */
  const win = (found: readonly number[], byKey: boolean, sound: boolean) => {
    const time = Math.max(1, Math.round((now() - bag.current.t0) / 1000));
    stopClock();
    setSecs(time);
    const before = getRec().best;
    const prev = before[scene.id];
    const better = prev === undefined || time < prev;
    if (better) saveBest(scene.id, time);
    const allBefore = SCENES.every((s) => before[s.id] !== undefined);
    const allNow = SCENES.every((s) => getRec().best[s.id] !== undefined);
    const still = reducedMotion();
    setG({ ...g, phase: "clear", found, hint: null, marks: [], clear: { secs: time, prev, better, firstAll: allNow && !allBefore } });
    if (sound) {
      // ラ・シ・ド と上がって、高いドの和音（新記録なら、さらに上で 2 つ）
      [9, 11, 12].forEach((n, k) => playNote({ n, kind: "box", v: 0.42 }, undefined, undefined, 0.36 + k * 0.11));
      [12, 16, 19].forEach((n) => playNote({ n, kind: "bell", v: 0.3 }, undefined, undefined, 0.74));
      if (better && prev !== undefined) [19, 24].forEach((n, k) => playNote({ n, kind: "chip", v: 0.2 }, undefined, undefined, 1.08 + k * 0.1));
    }
    setSaid(
      `クリア！ ${timeText(time)}。${prev === undefined ? "はじめてのクリアです。" : better ? "新記録です！" : `ベストは ${timeText(prev)}。`}${allNow && !allBefore ? "5\u00a0つの場面を、ぜんぶクリアしました！" : ""}`,
    );
    // クリアの画面が出てから：きょうのおねがい・ひみつ（すぐ次の場面へ進んでも、取り消さない）
    window.setTimeout(
      () => {
        track("machigai");
        if (allNow) unlock("machigai");
      },
      still ? 80 : 700,
    );
    // 結果が画面の外なら、見える所へ（キーボードなら［もう一度］を選んでおく）
    later(still ? 80 : 700, () => {
      resultRef.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
      if (byKey) againRef.current?.focus({ preventScroll: true });
    });
  };

  /** そこを調べる（x・y はマス。pad は当たりの余白（マス）。pic は押した絵） */
  const probe = (x: number, y: number, pad: number, pic: 0 | 1 | 2, byKey: boolean) => {
    if (g.phase !== "play") return;
    const b = bag.current;
    if (now() < b.missUntil) return;
    primeAudio();
    const sound = getSaved().sound;
    const inBox = (bx: Box, p: number) => x >= bx.x0 - p && x <= bx.x1 + 1 + p && y >= bx.y0 - p && y <= bx.y1 + 1 + p;
    let hit = -1;
    let near = Infinity;
    geo.boxes.forEach((bx, i) => {
      if (g.found.includes(i) || !inBox(bx, pad)) return;
      const c = centerOf(bx);
      const d = Math.hypot(x - c.x, y - c.y);
      if (d < near) {
        near = d;
        hit = i;
      }
    });
    if (hit < 0) {
      // もう見つけた所なら、はずれにしない
      if (g.found.some((i) => inBox(geo.boxes[i], pad))) {
        setSaid("そこは、もう見つけたよ");
        return;
      }
      b.missUntil = now() + MISS_WAIT;
      const id = ++b.ids;
      const round = g.round;
      setG({ ...g, marks: [...g.marks, { id, pic, x, y }] });
      later(800, () => setG((c) => (c.round !== round ? c : { ...c, marks: c.marks.filter((m) => m.id !== id) })));
      if (sound) playNote({ n: -12, kind: "pluck", v: 0.24 });
      setSaid("そこは、ちがうみたい");
      return;
    }
    const k = g.found.length;
    const found = [...g.found, hit];
    if (sound) {
      const n = SCALE[k % 8];
      playNote({ n, kind: "bell", v: 0.46 });
      playNote({ n: n + 7, kind: "box", v: 0.22 }, undefined, undefined, 0.08);
    }
    if (found.length === total) {
      win(found, byKey, sound);
      return;
    }
    setG({ ...g, found, hint: g.hint?.d === hit ? null : g.hint });
    setSaid(`見つけた！「${scene.diffs[hit].name}」 ${found.length} / ${total}`);
  };

  /** ヒント：見つけていないまちがいの 1 つのあたりを、少し光らせる（もう一度押すと、次のまちがい） */
  const hint = () => {
    if (g.phase !== "play") return;
    primeAudio();
    const left = scene.diffs.map((_, i) => i).filter((i) => !g.found.includes(i));
    if (!left.length) return;
    const was = g.hint?.d ?? -1;
    const d = left.find((i) => i > was) ?? left[0];
    const c = centerOf(geo.boxes[d]);
    // 光のまん中は、わざと少しずらす（あたりを教えるだけ）
    const x = Math.min(W - 4, Math.max(4, c.x + (rand() - 0.5) * 8));
    const y = Math.min(H - 4, Math.max(4, c.y + (rand() - 0.5) * 6));
    const key = ++bag.current.ids;
    const round = g.round;
    setG({ ...g, hints: g.hints + 1, hint: { d, x, y, key } });
    later(HINT_MS, () => setG((cc) => (cc.round !== round || cc.hint?.key !== key ? cc : { ...cc, hint: null })));
    if (getSaved().sound) playNote({ n: 19, kind: "chip", v: 0.16 });
    setSaid(`ヒント：絵の${areaName(c.x, c.y)}のあたりが、光っています`);
  };

  /* 指・マウス：押した所から動かさずに、はなしたときだけ（絵の上からページを動かすときは、押したことにしない） */
  const onDown = (e: ReactPointerEvent<HTMLElement>) => {
    setKbd(false);
    if (!e.isPrimary || e.button > 0) return;
    bag.current.down = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onUp = (n: 0 | 1) => (e: ReactPointerEvent<HTMLElement>) => {
    const d = bag.current.down;
    bag.current.down = null;
    if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const cell = r.width / W;
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    probe(x, y, Math.max(1.5, (e.pointerType === "mouse" ? 8 : 14) / cell), n, false);
  };
  const onCancel = () => {
    bag.current.down = null;
  };

  /* キーボード：矢印で枠を動かす（Shift で 1 マス）。Enter・スペースで「ここ！」（枠にかかっているまちがい） */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (g.phase !== "play" || e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 1 : STEP;
    let { x, y } = cur;
    if (e.key === "ArrowLeft") x -= step;
    else if (e.key === "ArrowRight") x += step;
    else if (e.key === "ArrowUp") y -= step;
    else if (e.key === "ArrowDown") y += step;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setKbd(true);
      // 枠にいちばん大きくかかっている、見つけていないまちがい
      let hit = -1;
      let most = 0;
      geo.boxes.forEach((bx, i) => {
        if (g.found.includes(i)) return;
        const ox = Math.min(cur.x + FRAME, bx.x1 + 1) - Math.max(cur.x, bx.x0);
        const oy = Math.min(cur.y + FRAME, bx.y1 + 1) - Math.max(cur.y, bx.y0);
        if (ox > 0 && oy > 0 && ox * oy > most) {
          most = ox * oy;
          hit = i;
        }
      });
      const c = hit >= 0 ? centerOf(geo.boxes[hit]) : { x: cur.x + FRAME / 2, y: cur.y + FRAME / 2 };
      probe(c.x, c.y, hit >= 0 ? 0.5 : 0, 2, true);
      return;
    } else return;
    e.preventDefault();
    setKbd(true);
    setCur({ x: Math.min(W - FRAME, Math.max(0, x)), y: Math.min(H - FRAME, Math.max(0, y)) });
  };

  const cleared = SCENES.filter((s) => best[s.id] !== undefined).length;
  const rb = best[scene.id];
  const c = g.clear;
  const next = (g.scene + 1) % SCENES.length;
  const live = g.phase !== "ready";

  /** 1 まいの絵（0＝もとの絵・1＝まちがいのある絵）。上に札。絵の上に、丸・ヒントの光・×・キーボードの枠を重ねる */
  const pic = (n: 0 | 1) => (
    <div className={`hs-mc-pic is-${n ? "b" : "a"}`}>
      <p className="hs-mc-tag" aria-hidden="true">
        {n ? "まちがいのある絵" : "もとの絵"}
      </p>
      <div className="hs-mc-art" role="img" aria-label={`${n ? "まちがいのある絵" : "もとの絵"}（${scene.place}）`} onPointerDown={onDown} onPointerUp={onUp(n)} onPointerCancel={onCancel}>
        <canvas
          ref={(el) => {
            picRefs.current[n] = el;
          }}
          width={W}
          height={H}
        />
        {live &&
          g.found.map((d, k) => {
            const bx = geo.boxes[d];
            const ct = centerOf(bx);
            return <span key={`r${d}`} className="hs-mc-ring" style={{ left: pct(ct.x, W), top: pct(ct.y, H), width: pct(ringOf(bx), W), "--c": DYES[k % 8], "--k": k } as CSSProperties} />;
          })}
        {g.hint && g.phase === "play" && (
          <span key={`h${g.hint.key}`} className="hs-mc-glow" style={{ left: pct(g.hint.x, W), top: pct(g.hint.y, H), width: pct(ringOf(geo.boxes[g.hint.d]) + 10, W) }} />
        )}
        {g.marks
          .filter((m) => m.pic === n || m.pic === 2)
          .map((m) => (
            <span key={`x${m.id}`} className="hs-mc-x" style={{ left: pct(m.x, W), top: pct(m.y, H) }} />
          ))}
        {kbd && g.phase === "play" && <span className="hs-mc-cur" style={{ left: pct(cur.x, W), top: pct(cur.y, H), width: pct(FRAME, W), height: pct(FRAME, H) }} />}
      </div>
    </div>
  );

  return (
    <section className="hm-sec hs-mc" aria-labelledby="hs-mc-h">
      <div className="hm-wrap">
        <h2 id="hs-mc-h" className="hm-h2 px-title">
          まちがい
          <wbr />
          さがし
        </h2>
        <p className="hm-lead">
          <span className="keep">{"2\u00a0まいの絵を見くらべて、"}</span>
          <span className="keep">ちがう所を見つけたら、</span>
          <span className="keep">絵を押してね。</span>
        </p>

        {/* 場面をえらぶ（小さな絵・名前・いちばんの時間。クリアした場面には王冠） */}
        <ul className="hs-mc-list" aria-label="場面をえらぶ">
          {SCENES.map((s, i) => {
            const t = best[s.id];
            return (
              <li key={s.id}>
                <button type="button" className="hs-mc-pick" aria-pressed={g.scene === i} onClick={(e) => pick(i, e.detail === 0)}>
                  <canvas
                    ref={(el) => {
                      thumbRefs.current[i] = el;
                    }}
                    className="hs-mc-thumb"
                    width={W}
                    height={H}
                    aria-hidden="true"
                  />
                  <span className="hs-mc-pick-n">{s.name}</span>
                  <span className={t !== undefined ? "hs-mc-pick-s is-ok" : "hs-mc-pick-s"}>{t !== undefined ? timeText(t) : "未クリア"}</span>
                  <span className="sr-only">{`（まちがい ${s.diffs.length}\u00a0こ）`}</span>
                  {t !== undefined && (
                    <span className="hs-mc-pick-ok" aria-hidden="true">
                      <Sprite name="crown" size={24} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="hs-mc-cleared">
          クリアした場面 <b>{cleared}</b> / {SCENES.length}
        </p>

        <div ref={matRef} className="hs-mc-mat">
          <p className="hs-mc-place">
            <span className="hs-mc-place-n">{scene.place}</span>
            <span className="hs-mc-place-b">{rb !== undefined ? `ベスト ${timeText(rb)}` : "未クリア"}</span>
          </p>
          <div className="hs-mc-stat">
            <p>
              <span className="hs-mc-k">見つけた</span>
              <span className="hs-mc-v">
                <b>{g.found.length}</b> / {total}
              </span>
              <span className="hs-mc-dots" aria-hidden="true">
                {scene.diffs.map((_, k) => (
                  <i key={k} className={k < g.found.length ? "is-on" : undefined} style={k < g.found.length ? ({ "--c": DYES[k % 8] } as CSSProperties) : undefined} />
                ))}
              </span>
            </p>
            <p>
              <span className="hs-mc-k">時間</span>
              <span className="hs-mc-v">
                <Time s={secs} />
              </span>
            </p>
            <button type="button" className="hs-mc-hint" onClick={hint} disabled={g.phase !== "play"}>
              <Sprite name="sparkle" size={22} />
              <span>ヒント</span>
            </button>
          </div>

          <div
            ref={pairRef}
            className={`hs-mc-pair is-${g.phase}`}
            tabIndex={g.phase === "play" ? 0 : -1}
            role="group"
            aria-label={"2\u00a0まいの絵。矢印キーで枠を動かして、Enter で「ここ！」"}
            onKeyDown={onKey}
            onFocus={(e) => {
              if (e.target === e.currentTarget && focusVisible(e.currentTarget)) setKbd(true);
            }}
            onBlur={(e) => {
              if (e.target === e.currentTarget) setKbd(false);
            }}
          >
            {pic(0)}
            {pic(1)}
            {/* 白紙（はじめる前は、2 まいの上に 1 まいの白い紙。はじめると、めくれて消える） */}
            <div className={`hs-mc-cover${live ? " is-off" : ""}`} aria-hidden={live || undefined}>
              {g.phase === "ready" && (
                <>
                  <Sprite name="shiro" size={54} className="hs-mc-cover-i" />
                  <p className="hs-mc-cover-t">
                    <span className="keep">{`まちがいは ${total}\u00a0こ。`}</span>
                    <span className="keep">見つけられるかな？</span>
                  </p>
                  <button ref={startRef} type="button" className="hs-mc-start" onClick={(e) => start(e.detail === 0)}>
                    <Sprite name="loupe" size={34} />
                    <span>はじめる</span>
                  </button>
                </>
              )}
            </div>
          </div>
          <p className="hs-mc-msg" aria-live="polite">
            {said}
          </p>
        </div>

        {c && (
          <div ref={resultRef} className={c.firstAll ? "hs-mc-clear is-all" : "hs-mc-clear"}>
            <Sprite name="trophy" size={70} className="hs-mc-clear-i" />
            <div className="hs-mc-clear-b">
              <p className="hs-mc-clear-t">クリア！</p>
              <p className="hs-mc-clear-n">
                <Time s={c.secs} />
              </p>
              <p className="hs-mc-clear-tags">
                {c.prev === undefined ? (
                  <span className="hs-mc-tagx">はじめてのクリア！</span>
                ) : c.better ? (
                  <>
                    <span className="hs-mc-tagx">新記録！</span>
                    <span className="hs-mc-was">これまでのベスト：{timeText(c.prev)}</span>
                  </>
                ) : (
                  <span className="hs-mc-was">ベスト：{timeText(c.prev)}</span>
                )}
                {g.hints === 0 ? <span className="hs-mc-tagx is-rainbow">ヒントなし！</span> : <span className="hs-mc-was">{`ヒント ${g.hints}\u00a0回`}</span>}
              </p>
              {c.firstAll && <p className="hs-mc-all">{"5\u00a0つの場面を、ぜんぶクリア！"}</p>}
              <ul className="hs-mc-names" aria-label="見つけたまちがい">
                {g.found.map((d, k) => (
                  <li key={d} style={{ "--c": DYES[k % 8] } as CSSProperties}>
                    {scene.diffs[d].name}
                  </li>
                ))}
              </ul>
            </div>
            <div className="hs-mc-clear-bar">
              <button ref={againRef} type="button" className="hm-btn hm-btn--main" onClick={(e) => reset(g.scene, e.detail === 0)}>
                もう一度
              </button>
              <button type="button" className="hm-btn" onClick={(e) => reset(next, e.detail === 0)}>
                つぎは「{SCENES[next].name}」
              </button>
            </div>
          </div>
        )}

        <div className="hs-mc-bar">
          {g.phase === "play" && (
            <button type="button" className="hm-btn" onClick={(e) => reset(g.scene, e.detail === 0, "最初からにしました。［はじめる］を押すと、絵が出ます")}>
              最初から
            </button>
          )}
          <SoundSwitch />
        </div>
        <p className="hs-mc-keys">{"キーボードでも遊べます（矢印キーで枠を動かして、Enter で「ここ！」。Shift を押しながらだと 1\u00a0マスずつ）"}</p>
      </div>
    </section>
  );
}
