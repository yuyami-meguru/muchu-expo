"use client";

/*
 * オルゴールをつくる（ひみつのホーム。v0.34.0）。
 * 2026-11-30 ユーザー「4 周目も足す」（「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」の 4 周目）
 * - マスは 8 つの音 × 16 拍。いちばん下がド（赤）、上へ レ・ミ…、いちばん上が高いド（ピンク）。白いバンダナの 8 色と同じ色・同じ音
 * - マスを押すと音が入る（［音を出す］がオンなら、その音が鳴る）。もう一度押すと消える。
 *   パソコンは、マウスでなぞると まとめて入れたり消したりできる。キーボードは矢印キーで動いて、スペースキーで入れる
 * - ［再生］で 16 拍をくり返す（オルゴールの音）。いまの拍の列が光って、入っている音のマスがはねる。音を出さない設定でも、光って動く
 * - ［おまかせ］きれいに聞こえる曲を作る・［白紙にもどす］（［もとにもどす］で取り消せる）・［曲を送る］（リンク /#box=…）
 * - 届いたリンクを開くと「曲が届きました」が出て、ここで聞ける。自分の曲は、届いた曲にさわるまで残しておく（［自分の曲にもどす］）
 * - 作った曲は、その端末のブラウザにだけ残す（localStorage の muchu-box。読めない・書けないブラウザでも遊べる。残らないだけ）
 * - 8 こ以上の音をならべて、最後の拍まで鳴らすと、ひみつ「オルゴール職人」（secret-found.ts の music）
 * - 軽くするため、拍が進むたびに React で描き直さない。列に印（data-now）を付けかえるだけで、光る・はねるは CSS（secret-musicbox.css）
 * - v0.36.0（2026-11-30 ユーザー「6 周目も足す」）：8 こ以上ならべると［この曲で夢中リズム］が出る。押すと下の夢中リズムへ動いて、
 *   夢中リズムが「じぶんの曲」（この曲から作った譜面）を選ぶ（合図は RHYTHM_MINE_EVENT）。夢中リズムが始まったら、鳴らしているオルゴールは止める
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { audioReady, playNote } from "./secret-sound";
import { emit, getSaved, on, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-musicbox.css";

const STEPS = 16;
const ROWS = 8;
/** 拍の番号（0〜15） */
const COLS = Array.from({ length: STEPS }, (_, i) => i);
/** 上から順に（高いド → ド） */
const ROW_ORDER = [7, 6, 5, 4, 3, 2, 1, 0] as const;
/** マスの左に書く音の名前（下から） */
const NAMES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
/** 読み上げる名前（上のドは「高いド」） */
const SAY = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "高いド"] as const;
/** はやさ（1 拍のミリ秒） */
const TEMPOS = [
  { ms: 340, label: "ゆっくり" },
  { ms: 250, label: "ふつう" },
  { ms: 180, label: "はやい" },
] as const;
const KEY = "muchu-box";
/** 音を先に予約しておく長さ（ミリ秒）。タイマーが少しおくれても、音の間がずれないように */
const AHEAD = 120;
/** ひみつ「オルゴール職人」に要る音の数 */
const MUSIC_AT = 8;
/** オルゴールのねじ（ドット絵。y は真ちゅうの黄、m は軸の灰） */
const KEY_ROWS = [".kkk...kkk.", "kwyyk.kwyyk", "kyyyykyyyyk", "kyyyykyyyyk", ".kkkkkkkkk.", "....kmk....", "....kmk....", "...kkkkk..."];

/** 曲：steps は 16 拍ぶん。1 拍は 8 つの音を 1 つの数にしたもの（ド＝1、レ＝2、ミ＝4 … 高いド＝128）。tempo は TEMPOS の番号 */
type Box = { steps: readonly number[]; tempo: number };
const BLANK: readonly number[] = COLS.map(() => 0);
const EMPTY: Box = { steps: BLANK, tempo: 1 };

const bits = (m: number) => {
  let n = 0;
  for (let r = 0; r < ROWS; r++) n += (m >> r) & 1;
  return n;
};
const countNotes = (steps: readonly number[]) => steps.reduce((n, m) => n + bits(m), 0);
const isOn = (b: Box, s: number, r: number) => ((b.steps[s] >> r) & 1) === 1;

/**
 * 送るリンク・残す形：「はやさ（0〜2）-16 拍ぶんの 2 けたの 16 進数」。
 * 例：1-0100040010… は、ふつうのはやさで、1 拍目にド・2 拍目は休み・3 拍目にミ…
 */
const encodeBox = (b: Box) => `${b.tempo}-${b.steps.map((m) => (m & 255).toString(16).padStart(2, "0")).join("")}`;
function decodeBox(text: string): Box | null {
  const m = /^([0-2])-([0-9a-f]{32})$/i.exec(text.trim());
  if (!m) return null;
  return { tempo: Number(m[1]), steps: COLS.map((i) => parseInt(m[2].slice(i * 2, i * 2 + 2), 16)) };
}

/* ───── 曲の置き場（この端末だけ）。画面の部品は useSyncExternalStore で読む ───── */
let box: Box = EMPTY;
let loaded = false;
/** 届いた曲を開く前の、自分の曲（［自分の曲にもどす］で使う） */
let mine: Box | null = null;
/** 届いた曲の知らせ（ページを行き来しても消えないよう、部品の外にも持つ。v0.35.0 の見直し） */
let giftInfo: { notes: number; back: boolean } | null = null;
const subs = new Set<() => void>();

function readBox(): Box {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      box = decodeBox(window.localStorage.getItem(KEY) ?? "") ?? EMPTY;
    } catch {
      /* 読めないブラウザでも、白紙から遊べる */
    }
  }
  return box;
}
/** 曲を変える（save が false のときは残さない：届いた曲を、さわる前） */
function setBox(next: Box, save = true) {
  box = next;
  if (save) {
    try {
      window.localStorage.setItem(KEY, encodeBox(next));
    } catch {
      /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは遊べる */
    }
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
const serverBox = () => EMPTY;

/** 1 つのマスを入れる・消す（入れたときは、その音を鳴らす） */
function setCell(s: number, r: number, onNow: boolean) {
  const b = readBox();
  const m = b.steps[s];
  const next = onNow ? m | (1 << r) : m & ~(1 << r);
  if (next === m) return;
  setBox({ ...b, steps: b.steps.map((x, i) => (i === s ? next : x)) });
  if (onNow && getSaved().sound) playNote({ n: SCALE[r], kind: "box", v: 0.55 });
}

/** 届いた曲を開く。自分の曲があれば、さわるまで残しておく（もどせるか を返す） */
function receiveGift(got: Box): boolean {
  if (!mine) mine = readBox();
  const back = countNotes(mine.steps) > 0 && encodeBox(mine) !== encodeBox(got);
  // 自分の曲が白紙なら、届いた曲をそのまま残す（読みこみ直しても聞ける）
  setBox(got, !back);
  return back;
}
function backToMine() {
  if (mine) setBox(mine);
  mine = null;
}

/* ───── 夢中リズム（secret-rhythm.tsx）とのつなぎ。2026-11-30 ユーザー「6 周目も足す」 ───── */

/** ［この曲で夢中リズム］の合図（window に送る）。夢中リズムが「じぶんの曲」を選ぶ */
export const RHYTHM_MINE_EVENT = "hs-rhythm-mine";
/** 夢中リズムが始まったときの合図（window に送る）。鳴らしているオルゴールは止める（音が重ならないように） */
export const RHYTHM_PLAY_EVENT = "hs-rhythm-play";
/** 夢中リズムの「じぶんの曲」に要る音の数（オルゴール職人と同じ 8 こ） */
export const MINE_AT = MUSIC_AT;

/** 夢中リズムに渡す曲。code は送るリンクと同じ形（同じ曲かを見る）・ms は 1 拍のミリ秒・speed ははやさのことば・notes は音の数 */
export type BoxForRhythm = { code: string; steps: readonly number[]; ms: number; speed: string; notes: number };
const forRhythmOf = (b: Box): BoxForRhythm => ({ code: encodeBox(b), steps: b.steps, ms: TEMPOS[b.tempo].ms, speed: TEMPOS[b.tempo].label, notes: countNotes(b.steps) });
let forRhythm: { box: Box; v: BoxForRhythm } | null = null;
const SERVER_FOR_RHYTHM = forRhythmOf(EMPTY);

/** いまのオルゴールの曲（曲が変わるまでは同じものを返す）。夢中リズムは、曲を選んだとき・始めたときに読む */
export function currentBoxForRhythm(): BoxForRhythm {
  const b = readBox();
  if (forRhythm?.box !== b) forRhythm = { box: b, v: forRhythmOf(b) };
  return forRhythm.v;
}
/** いまのオルゴールの曲を、画面の部品で読む（曲が変わると描き直す。サーバーで描くときは白紙） */
export const useBoxForRhythm = () => useSyncExternalStore(subscribe, currentBoxForRhythm, () => SERVER_FOR_RHYTHM);

/** 見出し（id）の所までなめらかに動いて、見出しに移る。アドレスに # を足さない（遊び場のメニュー secret-menu.tsx の go と同じ） */
export function showSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  // 読み上げ・キーボードの人のため、見出しに移る（見出しは押せるものではないので、tabindex を一時的に）
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/* ───── おまかせの曲 ───── */
/** ドレミソラと高いド（この 6 つだけで作ると、どう並べてもきれいに聞こえる） */
const PENTA = [0, 1, 2, 4, 5, 7];
const MOVES = [-2, -1, -1, 0, 1, 1, 2];
/** 作れなかったときの曲（ドミソラ ソミ ドミソ レミド） */
const FALLBACK = [1, 0, 4, 16, 32, 0, 16, 4, 1, 0, 4, 16, 2, 4, 1, 0];
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const clampP = (p: number) => Math.min(PENTA.length - 1, Math.max(0, p));
/** となりの音へ歩く（はしまで来たら、はね返る） */
const walk = (p: number, mv: number) => {
  const top = PENTA.length - 1;
  let q = p + mv;
  if (q < 0) q = -q;
  if (q > top) q = 2 * top - q;
  return clampP(q);
};

/**
 * おまかせの曲（押したときだけ呼ぶ）。前半 8 拍は、となりの音へ歩くように動く（裏の拍は、ときどき休む）。
 * 後半は、前半のはじめ 4 拍をくり返して（半分は 1 つ上げる）、最後はドへ帰る。同じ音は 3 つ続けない。1 拍目・9 拍目は、ときどき下にドを重ねる
 */
function randomSong(prev: readonly number[]): number[] {
  for (let t = 0; t < 30; t++) {
    const mel: number[] = COLS.map(() => -1);
    const sung: number[] = [];
    const put = (i: number, q: number) => {
      const n = sung.length;
      const v = n >= 2 && sung[n - 1] === q && sung[n - 2] === q ? walk(q, q > 2 ? -1 : 1) : q;
      mel[i] = v;
      sung.push(v);
      return v;
    };
    let p = put(0, pick([0, 2, 3]));
    for (let i = 1; i < 8; i++) {
      if (Math.random() < (i % 2 ? 0.3 : 0.08)) continue;
      p = put(i, walk(p, pick(MOVES)));
    }
    const up = Math.random() < 0.5 ? 1 : 0;
    for (let i = 0; i < 4; i++) if (mel[i] >= 0) p = put(8 + i, clampP(mel[i] + up));
    // 終わり：ド（ときどき高いド）へ、となりの音から帰る。最後の 1 拍は休み（くり返す前の ひと息）
    const fin = Math.random() < 0.8 ? 0 : PENTA.length - 1;
    if (Math.random() < 0.85) put(12, walk(p, pick(MOVES)));
    put(13, fin === 0 ? pick([1, 2]) : pick([3, 4]));
    mel[14] = fin;
    const steps = mel.map((x) => (x < 0 ? 0 : 1 << PENTA[x]));
    for (const i of [0, 8]) if (mel[i] > 1 && Math.random() < 0.5) steps[i] |= 1;
    if (countNotes(steps) > MUSIC_AT && steps.join() !== prev.join()) return steps;
  }
  return [...FALLBACK];
}

/* ───── 鳴らす ───── */
/**
 * 16 拍をくり返す。音は少し先まで予約して（AHEAD）、光はその時刻にタイマーで付けかえる。
 * 列（.hs-mb-col）に data-now を付けると、CSS でその列が光り、入っている音のマスがはねる。
 * onLoop は最後の拍まで来たとき。返す関数で止める（印も消す）
 */
function runBox(grid: HTMLElement, onLoop: () => void) {
  const cols = Array.from(grid.querySelectorAll<HTMLElement>(".hs-mb-col"));
  const timers = new Set<number>();
  let next = performance.now() + 60;
  let step = 0;
  let lit: HTMLElement | undefined;
  const show = (s: number) => {
    lit?.removeAttribute("data-now");
    lit = cols[s];
    lit?.setAttribute("data-now", "");
    if (s === STEPS - 1) onLoop();
  };
  const tick = () => {
    const now = performance.now();
    // 大きくおくれたとき（画面が消えていた など）は、まとめて鳴らさずに、いまから続ける
    if (next < now - 100) next = now + 30;
    while (next < now + AHEAD) {
      const s = step;
      const at = next;
      const mask = box.steps[s];
      // 音が止まっているとき（iPhone で電話が来た など）は、予約しない（戻ったときに一度に鳴らないように。v0.35.0 の見直し）
      if (mask && getSaved().sound && audioReady()) {
        const delay = Math.max(0, (at - performance.now()) / 1000);
        const v = bits(mask) > 2 ? 0.4 : 0.55;
        for (let r = 0; r < ROWS; r++) if ((mask >> r) & 1) playNote({ n: SCALE[r], kind: "box", v }, undefined, undefined, delay);
      }
      const id = window.setTimeout(
        () => {
          timers.delete(id);
          show(s);
        },
        Math.max(0, at - now),
      );
      timers.add(id);
      step = (s + 1) % STEPS;
      next = at + TEMPOS[box.tempo].ms;
    }
  };
  tick();
  const iv = window.setInterval(tick, 25);
  return () => {
    window.clearInterval(iv);
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    lit?.removeAttribute("data-now");
  };
}

/** 押した所のマスの番号（拍 × 8 ＋ 音。マスでなければ -1） */
function cellOf(t: EventTarget | null) {
  const el = t instanceof Element ? t.closest<HTMLElement>("[data-k]") : null;
  return el ? Number(el.dataset.k) : -1;
}

/** 曲を送る（スマホなどは「共有」から。できなければリンクを写す） */
async function sendBox(b: Box) {
  const url = `${location.origin}/#box=${encodeBox(b)}`;
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
  if (nav.share) {
    try {
      await nav.share({ title: "オルゴールの曲", text: "エンカレ夢中万博のひみつのホームで作った、オルゴールの曲です", url });
      return;
    } catch (e) {
      // 送るのをやめたときは、なにもしない。送れなかったとき（アプリの中のブラウザなど）は、リンクを写す
      if ((e as { name?: string })?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    emit({ type: "toast", title: "曲のリンクをコピーしました", sub: "リンクを開くと、オルゴールで聞けます" });
  } catch {
    window.prompt("このリンクを送ってください", url);
  }
}

export function SecretMusicBox() {
  const cur = useSyncExternalStore(subscribe, readBox, serverBox);
  const { sound } = useSaved();
  const [playing, setPlaying] = useState(false);
  /** 届いた曲（notes は音の数、back は［自分の曲にもどす］を出すか） */
  const [gift, setGiftState] = useState<{ notes: number; back: boolean } | null>(() => giftInfo);
  const setGift = (g: { notes: number; back: boolean } | null) => {
    giftInfo = g;
    setGiftState(g);
  };
  /** ［もとにもどす］で返す曲（白紙にもどした・おまかせにした、その前） */
  const [undo, setUndo] = useState<Box | null>(null);
  /** キーボードで動いているマス（拍 × 8 ＋ 音）。はじめは左上（1 拍目の高いド） */
  const [focusAt, setFocusAt] = useState(7);
  const [said, setSaid] = useState("");
  const secRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  /** 鳴らしているときの止める関数 */
  const stopRef = useRef<(() => void) | null>(null);
  /** 届いた曲の［きいてみる］から鳴らしているか */
  const giftPlay = useRef(false);
  /** マウスでなぞっているとき（on は入れるか消すか、from は押し始めたマス） */
  const drag = useRef<{ on: boolean; from: number; moved: boolean } | null>(null);
  /** なぞり終わりの「クリック」は、マスの切りかえにしない */
  const skipClick = useRef(false);
  const total = countNotes(cur.steps);

  // 画面が消えたとき（ほかのアプリ・タブへ）と、白紙の演出が始まったときは止める（音が重ならないように）。ページを離れたときも
  useEffect(() => {
    const halt = () => {
      if (!stopRef.current) return;
      stopRef.current();
      stopRef.current = null;
      setPlaying(false);
    };
    const onVis = () => {
      if (document.hidden) halt();
    };
    const off = on((e) => {
      if (e.type === "play") halt();
    });
    document.addEventListener("visibilitychange", onVis);
    // 夢中リズムが始まったときも止める（2026-11-30「6 周目も足す」）
    window.addEventListener(RHYTHM_PLAY_EVENT, halt);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(RHYTHM_PLAY_EVENT, halt);
      halt();
    };
  }, []);

  // 届いた曲（#box=…）。開いたら、オルゴールの所へ。同じページのまま # が変わったとき（リンクをもう一度押した など）も
  useEffect(() => {
    let t = 0;
    const read = () => {
      const m = /(?:^#|&)box=([0-2]-[0-9a-fA-F]{32})/.exec(location.hash);
      const got = m ? decodeBox(m[1]) : null;
      if (!got || countNotes(got.steps) === 0) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const back = receiveGift(got);
        setGift({ notes: countNotes(got.steps), back });
        setUndo(null);
        setSaid("曲が届きました。［きいてみる］で聞けます。");
        // リンクの # は消す（読みこみ直したとき、さわった曲が、また届いた曲にもどらないように）
        try {
          history.replaceState(null, "", location.pathname + location.search);
        } catch {
          /* 消せなくても聞ける */
        }
        secRef.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      }, 400);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", read);
    };
  }, []);

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
    setSaid("止めました。");
  };

  const start = (fromGift: boolean) => {
    primeAudio();
    const grid = gridRef.current;
    if (!grid) return;
    stopRef.current?.();
    giftPlay.current = fromGift;
    let loops = 0;
    stopRef.current = runBox(grid, () => {
      loops++;
      // 最後の拍まで鳴らした：8 こ以上なら、ひみつ。届いた曲を聞いたら、ひみつ「届いたメロディ」も
      if (countNotes(readBox().steps) >= MUSIC_AT) unlock("music");
      if (giftPlay.current && loops === 1) unlock("gift");
    });
    setPlaying(true);
    // きょうのおねがい「オルゴールで曲を鳴らす」（v0.37.0）：音が 1 つもないときは数えない
    if (countNotes(readBox().steps) > 0) track("box");
    setSaid(`オルゴールを鳴らしています（${countNotes(readBox().steps)} この音）。`);
  };

  /** 人がマスを切りかえた */
  const flip = (k: number) => {
    primeAudio();
    const s = k >> 3;
    const r = k & 7;
    setCell(s, r, !isOn(readBox(), s, r));
    setUndo(null);
  };

  const onGridClick = (e: ReactMouseEvent) => {
    const k = cellOf(e.target);
    if (k < 0) return;
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    flip(k);
  };

  // パソコン：マウスでなぞると、押し始めたマスと同じ向き（入れる・消す）に、まとめて変える（指では、ページを動かせるように なぞらない）
  const onDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const k = cellOf(e.target);
    if (k < 0) return;
    drag.current = { on: !isOn(readBox(), k >> 3, k & 7), from: k, moved: false };
    const end = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (drag.current?.moved) {
        skipClick.current = true;
        window.setTimeout(() => {
          skipClick.current = false;
        }, 0);
      }
      drag.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const onOver = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerType !== "mouse" || !(e.buttons & 1)) return;
    const k = cellOf(e.target);
    if (k < 0 || (k === d.from && !d.moved)) return;
    primeAudio();
    if (!d.moved) {
      d.moved = true;
      setCell(d.from >> 3, d.from & 7, d.on);
    }
    setCell(k >> 3, k & 7, d.on);
    setUndo(null);
  };

  // キーボード：矢印キーで動く（上下は音の高さ、左右は拍）。Home・End で最初・最後の拍へ。スペースキー・Enter で入れる・消す（ボタンのまま）
  const onKey = (e: ReactKeyboardEvent) => {
    const k = cellOf(e.target);
    if (k < 0) return;
    let s = k >> 3;
    let r = k & 7;
    switch (e.key) {
      case "ArrowRight":
        s = Math.min(STEPS - 1, s + 1);
        break;
      case "ArrowLeft":
        s = Math.max(0, s - 1);
        break;
      case "ArrowUp":
        r = Math.min(ROWS - 1, r + 1);
        break;
      case "ArrowDown":
        r = Math.max(0, r - 1);
        break;
      case "Home":
        s = 0;
        break;
      case "End":
        s = STEPS - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    const nk = s * 8 + r;
    setFocusAt(nk);
    gridRef.current?.querySelector<HTMLElement>(`[data-k="${nk}"]`)?.focus();
  };
  const onFocus = (e: ReactFocusEvent) => {
    const k = cellOf(e.target);
    if (k >= 0) setFocusAt(k);
  };

  const omakase = () => {
    primeAudio();
    const b = readBox();
    setUndo(countNotes(b.steps) > 0 ? b : null);
    const steps = randomSong(b.steps);
    setBox({ ...b, steps });
    setSaid(`おまかせで、${countNotes(steps)} この音の曲を作りました。`);
  };
  const clear = () => {
    const b = readBox();
    if (countNotes(b.steps) === 0) return;
    setUndo(b);
    setBox({ ...b, steps: BLANK });
    setSaid("白紙にもどしました。");
  };
  const doUndo = () => {
    if (!undo) return;
    setBox(undo);
    setUndo(null);
    setSaid("もとにもどしました。");
  };
  const setTempo = (i: number) => setBox({ ...readBox(), tempo: i });
  const goMine = () => {
    backToMine();
    setGift(null);
    setUndo(null);
    setSaid("自分の曲にもどしました。");
  };
  /** ［この曲で夢中リズム］：鳴らしていたら止めて、下の夢中リズムへ。夢中リズムが「じぶんの曲」を選ぶ（2026-11-30「6 周目も足す」） */
  const toRhythm = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
    window.dispatchEvent(new CustomEvent(RHYTHM_MINE_EVENT));
    showSection("hs-rh-h");
  };

  return (
    <section ref={secRef} className={playing ? "hm-sec hm-sec--alt hs-mb is-playing" : "hm-sec hm-sec--alt hs-mb"} aria-labelledby="hs-mb-h">
      <div className="hm-wrap">
        <h2 id="hs-mb-h" className="hm-h2 px-title">
          オルゴールをつくる
        </h2>
        <p className="hm-lead">
          <span className="keep">マスを押して音をならべると、</span>
          <span className="keep">オルゴールが曲をかなでます。</span>
        </p>

        {gift && (
          <div className="hs-mb-gift">
            <p>
              <b>曲が届きました</b>
              <span>
                <span className="keep">だれかが、このオルゴールで</span>
                <span className="keep">{`作った曲です（${gift.notes}\u00a0この音）`}</span>
              </span>
            </p>
            <div className="hs-mb-gift-bar">
              <button
                type="button"
                className="hm-btn hm-btn--main"
                onClick={() => {
                  if (playing) stop();
                  else start(true);
                }}
              >
                {playing ? "とめる" : "きいてみる"}
              </button>
              {gift.back && (
                <button type="button" className="hm-btn" onClick={goMine}>
                  自分の曲にもどす
                </button>
              )}
            </div>
          </div>
        )}

        <div className="hs-mb-box">
          {/* オルゴールのねじ（箱の上。鳴らしているあいだ回る。飾り） */}
          <Pixels rows={KEY_ROWS} size={33} className="hs-mb-key" />
          <div className="hs-mb-paper">
            <div
              ref={gridRef}
              className="hs-mb-grid"
              role="group"
              aria-label="オルゴールのマス（8 つの音 × 16 拍）"
              aria-describedby="hs-mb-help"
              style={{ "--step": `${TEMPOS[cur.tempo].ms}ms` } as CSSProperties}
              onClick={onGridClick}
              onKeyDown={onKey}
              onFocus={onFocus}
              onPointerDown={onDown}
              onPointerOver={onOver}
            >
              {[0, 8].map((h) => (
                <div key={h} className="hs-mb-half">
                  <div className="hs-mb-labs" aria-hidden="true">
                    <span className="hs-mb-num" />
                    {ROW_ORDER.map((r) => (
                      <span key={r} className="hs-mb-lab" data-r={r}>
                        {NAMES[r]}
                      </span>
                    ))}
                  </div>
                  {COLS.slice(h, h + 8).map((s) => (
                    <div key={s} className={(s >> 2) % 2 ? "hs-mb-col is-alt" : "hs-mb-col"}>
                      <span className={s % 4 ? "hs-mb-num" : "hs-mb-num is-bar"} aria-hidden="true">
                        {s + 1}
                      </span>
                      {ROW_ORDER.map((r) => {
                        const k = s * 8 + r;
                        return (
                          <button
                            key={r}
                            type="button"
                            className="hs-mb-c"
                            data-k={k}
                            data-r={r}
                            aria-pressed={isOn(cur, s, r)}
                            aria-label={`${s + 1} 拍目の ${SAY[r]}`}
                            tabIndex={k === focusAt ? 0 : -1}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="hs-mb-info">
          <p className="hs-mb-count">
            ならべた音 <b>{total}</b> こ
          </p>
          {undo && (
            <button type="button" className="hs-mb-undo" onClick={doUndo}>
              もとにもどす
            </button>
          )}
          {/* 夢中リズムで、この曲を遊ぶ（8 こ以上で出る。それまでは、あといくつかを書く）。2026-11-30「6 周目も足す」 */}
          {total >= MINE_AT ? (
            <button type="button" className="hs-mb-rh" onClick={toRhythm}>
              <Sprite name="note" size={18} />
              この曲で夢中リズム
            </button>
          ) : (
            <p className="hs-mb-rh-note">{`あと\u00a0${MINE_AT - total}\u00a0こならべると、夢中リズムでも遊べます`}</p>
          )}
        </div>

        <div className="hs-mb-bar">
          <button
            type="button"
            className="hm-btn hm-btn--main hs-mb-play"
            onClick={() => {
              if (playing) stop();
              else start(false);
            }}
          >
            <span className="hs-mb-play-i" aria-hidden="true">
              {playing ? "■" : "▶"}
            </span>
            {playing ? "とめる" : "再生"}
          </button>
          <button type="button" className="hm-btn hs-mb-omakase" onClick={omakase}>
            おまかせ
          </button>
          <button type="button" className="hm-btn" onClick={clear} disabled={total === 0}>
            白紙にもどす
          </button>
          <button type="button" className="hm-btn" onClick={() => void sendBox(readBox())} disabled={total === 0}>
            曲を送る
          </button>
        </div>
        <div className="hs-mb-sub">
          <div className="hs-mb-speed" role="group" aria-label="オルゴールのはやさ">
            <span className="hs-mb-speed-l" aria-hidden="true">
              はやさ
            </span>
            {TEMPOS.map((t, i) => (
              <button key={t.ms} type="button" aria-pressed={cur.tempo === i} onClick={() => setTempo(i)}>
                {t.label}
              </button>
            ))}
          </div>
          <SoundSwitch />
        </div>
        <p className="hs-mb-hint">
          <span className="keep">マスを押すと音が入り、</span>
          <span className="keep">もう一度押すと消えます。</span>
          <span className="keep hs-mb-keys">マウスでなぞると、まとめて入れられます。</span>
          <span className="keep hs-mb-keys">キーボードは矢印キーとスペースキーで。</span>
          {!sound && <span className="keep hs-mb-mute">音は［音を出す］をオンにすると鳴ります。</span>}
        </p>
        <p id="hs-mb-help" className="sr-only">
          矢印キーでマスを動いて、スペースキーで音を入れたり消したりできます。上下は音の高さ、左右は拍です。
        </p>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
