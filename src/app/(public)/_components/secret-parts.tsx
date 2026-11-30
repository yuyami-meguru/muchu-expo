"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLive } from "@/components/live/live-provider";
import { Sprite } from "@/components/pixel/sprites";
import { AwardBanner } from "./award-banner";
import { SCALE } from "./opening/util";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock, update, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import { countUp } from "./secret-together";
import { SurveyEntry } from "./survey-entry";

/*
 * ひみつのホーム（secret-home.tsx）の、押したり読み直したりで変わるところ
 */

/** 染める色（ドット絵の色に合わせた 8 色。赤・オレンジ・黄・緑・水色・青・紫・ピンク）。ドレミファソラシドの順 */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const COLOR_NAMES = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"];
const DO_RE_MI = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
const UP = "0,1,2,3,4,5,6,7";
const DOWN = "7,6,5,4,3,2,1,0";

/** まねっこメロディ（v0.33.0）：off（していない）・show（バンダナがお手本を鳴らしている）・input（まねして押す番）・over（まちがえた） */
type Game = { phase: "off" | "show" | "input" | "over"; seq: number[]; pos: number };
const GAME_OFF: Game = { phase: "off", seq: [], pos: 0 };
/** 8 枚のどれか（押したときと、タイマーの中だけで呼ぶ） */
const randDye = () => Math.floor(Math.random() * 8);

/** メロディ（i は 0〜7 のバンダナ、d は前の音からのミリ秒） */
type Melody = { i: number; d: number }[];
const MAX_NOTES = 48;

/** おてほん（このサイトのために作ったメロディ） */
const OTEHON: Melody = [
  [0, 0], [2, 320], [4, 320], [2, 320], [3, 320], [5, 320], [4, 640], [2, 320],
  [4, 320], [7, 320], [6, 320], [5, 320], [4, 320], [7, 640], [4, 480], [7, 480],
].map(([i, d]) => ({ i, d }));

/** メロディを、送るリンクの文字にする（例：0-0.2-6.4-6） */
const encodeMelody = (m: Melody) => m.map((x) => `${x.i}-${Math.min(99, Math.round(x.d / 50))}`).join(".");
function decodeMelody(text: string): Melody | null {
  const out: Melody = [];
  // 形のちがう区切り（末尾の「.」など）は飛ばす（1 つこわれていても、残りは聞けるように）
  for (const part of text.split(".")) {
    const m = /^([0-7])-(\d{1,2})$/.exec(part);
    if (m) out.push({ i: Number(m[1]), d: Number(m[2]) * 50 });
    if (out.length >= MAX_NOTES) break;
  }
  return out.length >= 2 ? out : null;
}

/**
 * 白いバンダナが 8 枚。1 枚ずつ押すと、その色に染まって音が鳴る（8 色＝ドレミファソラシド。音は［音を出す］がオンのとき）。
 * ［色をつける］を押すと、1 枚ずつ順にそれぞれの色になる（もう 1 度押すと白にもどる）。
 * 開いた時は白（「同じ白から」）。押すまで変わらないので、下の方まで読んでから押しても見られる。
 * v0.32.0：ユーザー「限界まで面白さやギミックの追加を」→ バンダナを楽器に。左から順に鳴らす・右から順に鳴らす、はひみつ。
 * 「もっと遊ぶ」で、おてほんを聞く・録音して聞く・メロディをリンクで送る（届いたリンクを開くと、ここで聞ける。#melody=…）
 */
export function Bandanas() {
  const [dyed, setDyed] = useState<boolean[]>(() => DYES.map(() => false));
  // 押した回数（音の名前が立ちのぼる飾りを、押すたびに出し直す）
  const [taps, setTaps] = useState<number[]>(() => DYES.map(() => 0));
  const [wave, setWave] = useState(0);
  const [said, setSaid] = useState("");
  const [recording, setRecording] = useState(false);
  const [song, setSong] = useState<Melody | null>(null);
  const [playing, setPlaying] = useState<"" | "otehon" | "song" | "gift">("");
  const [gift, setGift] = useState<Melody | null>(null);
  const [copied, setCopied] = useState(false);
  const [game, setGame] = useState<Game>(GAME_OFF);
  const [lit, setLit] = useState(-1);
  // まねっこメロディのいまの状態の写し（タイマーの中から読むため）
  const gameRef = useRef<Game>(GAME_OFF);
  const gameTimers = useRef<number[]>([]);
  const seq = useRef<number[]>([]);
  const rec = useRef<number[][]>([]);
  const timers = useRef<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  // 染まり具合の写し（あとで鳴らすメロディの中からも、いまの状態を読むため）
  const dyedRef = useRef(dyed);
  const { sound: soundOn, copyBest } = useSaved();
  const all = dyed.every(Boolean);

  // 届いたメロディ（#melody=…）。開いたら、バンダナの所へ。同じページのまま # が変わったとき（リンクをもう一度押したなど）も
  useEffect(() => {
    let t = 0;
    const read = () => {
      const m = /(?:^#|&)melody=([0-9.-]+)/.exec(location.hash);
      const got = m ? decodeMelody(m[1]) : null;
      if (!got) return;
      clearTimeout(t);
      t = window.setTimeout(() => {
        setGift(got);
        box.current?.closest("section")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      }, 400);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", read);
    };
  }, []);
  useEffect(
    () => () => {
      timers.current.forEach((t) => clearTimeout(t));
      gameTimers.current.forEach((t) => clearTimeout(t));
    },
    [],
  );

  /** 1 枚を鳴らす（manual は、人が押したとき。順番のひみつ・録音は、人が押したときだけ。at は押した時刻） */
  const hit = (i: number, manual: boolean, at = 0) => {
    const sound = getSaved().sound;
    if (sound) playNote({ n: SCALE[i], kind: "box", v: 0.6 });
    const next = dyedRef.current.map((x, j) => x || j === i);
    dyedRef.current = next;
    setDyed(next);
    if (manual && next.every(Boolean)) unlock("dye");
    setTaps((t) => t.map((x, j) => (j === i ? x + 1 : x)));
    if (!manual) return;
    countUp("notes");
    track("notes");
    setSaid(`${COLOR_NAMES[i]}（${DO_RE_MI[i]}）`);
    if (sound) {
      update((s) => (s.notes.includes(i) ? s : { ...s, notes: [...s.notes, i] }));
      if (getSaved().notes.length >= 8) unlock("notes8");
    }
    if (recording && rec.current.length < MAX_NOTES) rec.current.push([i, at]);
    // 順番のひみつ：左から（ドレミファソラシド）・右から（ドシラソファミレド）
    seq.current = [...seq.current, i].slice(-8);
    const k = seq.current.join(",");
    if (k === UP || k === DOWN) {
      unlock(k === UP ? "up" : "down");
      seq.current = [];
      setWave((w) => w + 1);
      if (sound) for (const [d, n] of [0, 4, 7, 12].entries()) playNote({ n: k === UP ? n : n - 12, kind: "bell", v: 0.42 }, undefined, undefined, d * 0.09);
    }
  };

  /* ───── まねっこメロディ（v0.33.0）：バンダナが鳴らした順に、まねして押す。1 回ごとに 1 つずつ長くなる ───── */
  const setG = (g: Game) => {
    gameRef.current = g;
    setGame(g);
  };
  const clearGame = () => {
    gameTimers.current.forEach((t) => clearTimeout(t));
    gameTimers.current = [];
  };
  /** お手本の 1 つ（光って鳴る。染めはしない） */
  const flash = (i: number, ms: number) => {
    if (getSaved().sound) playNote({ n: SCALE[i], kind: "box", v: 0.6 });
    setLit(i);
    setTaps((t) => t.map((x, j) => (j === i ? x + 1 : x)));
    gameTimers.current.push(window.setTimeout(() => setLit(-1), ms));
  };
  /** お手本を鳴らしてから、まねする番へ（長くなるほど、少し速く） */
  const showSeq = (seqNow: number[]) => {
    clearGame();
    setG({ phase: "show", seq: seqNow, pos: 0 });
    setSaid(`おぼえてね（${seqNow.length} こ）`);
    const iv = Math.max(320, 640 - seqNow.length * 28);
    seqNow.forEach((i, k) => gameTimers.current.push(window.setTimeout(() => flash(i, iv * 0.6), 700 + k * iv)));
    gameTimers.current.push(
      window.setTimeout(
        () => {
          setG({ phase: "input", seq: seqNow, pos: 0 });
          // 読み上げの人にも分かるよう、お手本の色の順も伝える（音を出さない人・画面を見ない人も遊べるように。v0.35.0 の見直し）
          setSaid(`どうぞ！ 同じ順に ${seqNow.length} こ押してね。お手本は ${seqNow.map((i) => COLOR_NAMES[i]).join("、")}`);
        },
        700 + seqNow.length * iv,
      ),
    );
  };
  const startGame = () => {
    primeAudio();
    stopPlay();
    showSeq([randDye()]);
  };
  const stopGame = () => {
    clearGame();
    setLit(-1);
    setG(GAME_OFF);
  };
  /** まねする番に押したとき */
  const gameInput = (i: number) => {
    const g = gameRef.current;
    if (g.phase !== "input") return;
    if (g.seq[g.pos] !== i) {
      // まちがえた：低い音で「ブブー」
      if (getSaved().sound) {
        playNote({ n: -12, kind: "chip", v: 0.5 });
        playNote({ n: -13, kind: "chip", v: 0.5 }, undefined, undefined, 0.16);
      }
      const got = g.seq.length - 1;
      setG({ ...g, phase: "over" });
      setSaid(`ざんねん！ ${got} こまで できました`);
      if (got > getSaved().copyBest) update((s) => ({ ...s, copyBest: got }));
      return;
    }
    const pos = g.pos + 1;
    if (pos < g.seq.length) {
      setG({ ...g, pos });
      return;
    }
    // ぜんぶ合っていた：1 つ足して、次のお手本へ
    const n = g.seq.length;
    if (n > getSaved().copyBest) update((s) => ({ ...s, copyBest: n }));
    if (n >= 8) unlock("copy8");
    track("copy");
    setG({ ...g, pos, phase: "show" });
    setSaid(`せいかい！ ${n} こ`);
    if (getSaved().sound) [0, 4, 7].forEach((m, k) => playNote({ n: m + 12, kind: "bell", v: 0.32 }, undefined, undefined, 0.25 + k * 0.07));
    clearGame();
    gameTimers.current.push(window.setTimeout(() => showSeq([...g.seq, randDye()]), 900));
  };

  /** 人が押した（ボタン・キーボード） */
  const press = (i: number, at: number) => {
    primeAudio();
    hit(i, true, at);
    gameInput(i);
  };

  // パソコン：バンダナが見えているあいだは、キーボードの 1〜8 でも鳴らせる（演出が出ているときは鳴らさない）
  const tapRef = useRef<(i: number, at: number) => void>(() => {});
  useEffect(() => {
    tapRef.current = press;
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let shown = false;
    const io = new IntersectionObserver((es) => {
      shown = es.some((e) => e.isIntersecting);
    });
    io.observe(el);
    const onKey = (e: KeyboardEvent) => {
      if (!shown || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !/^[1-8]$/.test(e.key)) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]") || document.querySelector(".hs-open")) return;
      tapRef.current(Number(e.key) - 1, e.timeStamp);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      io.disconnect();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function stopPlay() {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
    setPlaying("");
  }

  /** メロディを、バンダナで鳴らす */
  const play = (m: Melody, what: "otehon" | "song" | "gift") => {
    primeAudio();
    stopPlay();
    setPlaying(what);
    let at = 0;
    m.forEach((x, k) => {
      at += k === 0 ? 0 : Math.max(60, x.d);
      timers.current.push(window.setTimeout(() => hit(x.i, false), at));
    });
    timers.current.push(
      window.setTimeout(() => {
        setPlaying("");
        if (what === "song" && m.length >= 6) unlock("compose");
        if (what === "gift") unlock("gift");
      }, at + 700),
    );
    setSaid(what === "otehon" ? "おてほんのメロディを鳴らしています。" : "メロディを鳴らしています。");
  };

  const toggleRec = () => {
    primeAudio();
    if (!recording) {
      stopPlay();
      rec.current = [];
      setRecording(true);
      setSaid("録音しています。バンダナを押してください。");
      return;
    }
    setRecording(false);
    const r = rec.current;
    const m: Melody = r.map(([i, t], k) => ({ i, d: k === 0 ? 0 : Math.min(4950, t - r[k - 1][1]) }));
    setSong(m.length >= 2 ? m : null);
    setSaid(m.length >= 2 ? `${m.length} この音を録音しました。` : "録音できた音がありません。");
  };

  const share = async () => {
    if (!song) return;
    const url = `${location.origin}/#melody=${encodeMelody(song)}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: "白いバンダナのメロディ", text: "エンカレ夢中万博のひみつのホームで作ったメロディです", url });
        return;
      } catch (e) {
        // 送るのをやめたときは、なにもしない。送れなかったとき（アプリの中のブラウザなど）は、リンクを写す
        if ((e as { name?: string })?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("このリンクを送ってください", url);
    }
  };

  const dyeAll = () => {
    primeAudio();
    const on = !all;
    dyedRef.current = DYES.map(() => on);
    setDyed(dyedRef.current);
    setSaid(on ? "白いバンダナが、8 枚ともちがう色になりました。" : "白にもどしました。");
    if (on) {
      unlock("dye");
      setWave((w) => w + 1);
      if (getSaved().sound) DYES.forEach((_, i) => playNote({ n: SCALE[i], kind: "box", v: 0.45 }, undefined, undefined, i * 0.12));
    }
  };

  return (
    <div className="hs-dye" ref={box}>
      {gift && (
        <div className="hs-gift">
          <p>
            <b>メロディが届きました</b>
            <span>だれかが、このバンダナで作ったメロディです（{gift.length} この音）</span>
          </p>
          <button type="button" className="hm-btn hm-btn--main" onClick={() => (playing === "gift" ? stopPlay() : play(gift, "gift"))}>
            {playing === "gift" ? "とめる" : "きいてみる"}
          </button>
        </div>
      )}
      {/* 波（全部がはねる）は、2 つの同じ動きを交互に使って、押すたびに始めからにする（作り直すと、押していた所が外れる） */}
      <div className={wave ? `hs-bandanas is-wave${wave % 2}` : "hs-bandanas"}>
        {DYES.map((c, i) => (
          <button
            key={c}
            type="button"
            className={`hs-bd${dyed[i] ? " is-dyed" : ""}${lit === i ? " is-lit" : ""}`}
            style={{ "--c": c, "--i": i } as CSSProperties}
            aria-label={`${COLOR_NAMES[i]}のバンダナ（${DO_RE_MI[i]}）`}
            onClick={(e) => press(i, e.timeStamp)}
          >
            <Sprite name="bandana" size={72} className="hs-bandana" />
            {taps[i] > 0 && (
              <span key={taps[i]} className="hs-bd-note" aria-hidden="true">
                {DO_RE_MI[i]}
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="hs-dye-hint">
        <span className="keep">1 枚ずつ押すと、</span>
        <span className="keep">その色に染まって</span>
        <span className="keep">音が鳴ります（ドレミファソラシド）。</span>
        <span className="keep hs-dye-keys">キーボードの 1〜8 でも鳴らせます。</span>
      </p>
      <div className="hs-dye-bar">
        <button type="button" className="hm-btn hm-btn--main hs-dye-btn" aria-pressed={all} onClick={dyeAll}>
          {all ? "白にもどす" : "色をつける"}
        </button>
        <button type="button" className="hm-btn hs-copy-btn" onClick={game.phase === "off" ? startGame : stopGame} aria-pressed={game.phase !== "off"}>
          {game.phase === "off" ? "まねっこメロディ" : "まねっこをやめる"}
        </button>
        <SoundSwitch />
      </div>
      {game.phase !== "off" && (
        <div className={`hs-copy is-${game.phase}`}>
          <p className="hs-copy-t">
            {game.phase === "show" && "おぼえてね…"}
            {game.phase === "input" && `どうぞ！（${game.pos} / ${game.seq.length}）`}
            {game.phase === "over" && `ざんねん！ ${game.seq.length - 1} こまで できました`}
          </p>
          <p className="hs-copy-s">{`さいこう ${Math.max(copyBest, game.phase === "over" ? game.seq.length - 1 : 0)} こ`}</p>
          {game.phase === "over" && (
            <button type="button" className="hm-btn hm-btn--main" onClick={startGame}>
              もう一度
            </button>
          )}
        </div>
      )}
      <details className="hs-more">
        <summary>もっと遊ぶ（おてほん・録音・メロディを送る）</summary>
        <div className="hs-more-in">
          <button type="button" className="hm-btn" onClick={() => (playing === "otehon" ? stopPlay() : play(OTEHON, "otehon"))}>
            {playing === "otehon" ? "とめる" : "おてほんを聞く"}
          </button>
          <button type="button" className={recording ? "hm-btn hs-rec is-rec" : "hm-btn hs-rec"} aria-pressed={recording} onClick={toggleRec}>
            <span className="hs-rec-dot" aria-hidden="true" />
            {recording ? "録音をとめる" : "録音する"}
          </button>
          <button type="button" className="hm-btn" disabled={!song || recording} onClick={() => song && (playing === "song" ? stopPlay() : play(song, "song"))}>
            {playing === "song" ? "とめる" : "録音を聞く"}
          </button>
          <button type="button" className="hm-btn" disabled={!song || recording} onClick={share}>
            {copied ? "リンクをコピーしました" : "メロディを送る"}
          </button>
          <p className="hs-more-note">
            <span className="keep">［録音する］を押してから、</span>
            <span className="keep">バンダナを押してね（{MAX_NOTES} こまで）。</span>
            <span className="keep">送ったリンクを開くと、</span>
            <span className="keep">ここでメロディが聞けます。</span>
            {!soundOn && <span className="keep">音は［音を出す］をオンにすると鳴ります。</span>}
          </p>
        </div>
      </details>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

/** 夢中アワードの発表（発表したとき）と、アンケート（受け付けているとき）。どちらも無ければ何も出さない */
export function SecretTop({ awardTitle }: { awardTitle: string }) {
  const live = useLive();
  if (!live.awardOn && live.surveyOpen === false) return null;
  return (
    <div className="hm-top hs-top">
      <div className="hm-wrap hm-top-in">
        <AwardBanner title={awardTitle} />
        <SurveyEntry after />
      </div>
    </div>
  );
}
