"use client";

/*
 * ひみつの放送局（ひみつのホーム。v0.38.0）。2026-12-01 ユーザー「8 周目も足す」
 * あの日、館内に BGM とお知らせを流していた放送局を、押して遊べる放送卓（ドット絵の卓）にした。
 * - 上の段：ON AIR のランプ（なにかを流しているあいだ光る。BGM も）と、電光掲示板（流したものの字が、右から左へ流れる）。
 *   上の段は、卓を見ているあいだ画面の上に貼りつく（スマホで下のボタンを押しても、ランプと掲示板が見えるように）
 * - チャイム：はじまり（ピンポンパンポーン。上がる 4 つの音）・おわり（下がる 4 つの音）。鉄琴のような音
 * - お知らせ：12 こ。このページのために書いた、放送ごっこの文（人の名前や、あの日の本当のこと（売り切れなど）は書かない）。
 *   押すと掲示板と、読み上げ用の所（aria-live）に出る。［音を出す］がオンなら、ブラウザの声（日本語）で読み上げる（読めないブラウザは、字だけ）
 * - BGM：このページのために作った短いピコピコの曲が 3 つ（のんびり・おまつり・ゆうやけ）。流すのは 1 つずつ。押すと流れて、もう一度押すと止まる。
 *   チャイム・お知らせのあいだは小さくなる（本当の放送のように）。音の大きさは、つまみで。
 *   止まるとき：もう一度押す・ほかの BGM・ほかのタブやアプリへ移る・このページを離れる・3 分たつ・白紙の演出や夢中リズムが始まる
 * - こうかおん：拍手・ファンファーレ・ドラムロール・ピンポーン・ブッブー・ちゃんちゃん（音のファイルは使わず、ブラウザの中で作る）
 * - 音が出るのは［音を出す］をオンにした人だけ。オフでも、ランプと掲示板は動く（はじめて押したときに、音の出し方を知らせる）
 * - ひみつ「放送のおやくそく」（onair）：はじまりのチャイム → お知らせ（どれでも）→ おわりのチャイム の順に、90 秒のうちに流す。
 *   あいだに BGM・こうかおんを押してもよい。音がオフでも見つかる
 * - きょうのおねがい「ひみつの放送局で 5 回流す」：ボタンを押すたびに track("radio")（BGM は流しはじめたときだけ。止めたときは数えない）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import { RHYTHM_PLAY_EVENT } from "./secret-musicbox";
import { audioReady, makeBus, type Bus } from "./secret-sound";
import { emit, getSaved, on, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-radio.css";

/** 白いバンダナの 8 色（ドレミファソラシドの順） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;

/* ───── ボタン ───── */

type ChimeId = "start" | "end";
/** チャイム（notes は、ド（C5）から何半音か。ファ・ラ・ド・ファ） */
const CHIMES: readonly { id: ChimeId; name: readonly string[]; led: string; say: string; notes: readonly number[]; c: string }[] = [
  { id: "start", name: ["はじまりの", "チャイム"], led: "♪ ピンポンパンポーン ↑", say: "はじまりのチャイム（ピンポンパンポーン）", notes: [-7, -3, 0, 5], c: "#f7d03a" },
  { id: "end", name: ["おわりの", "チャイム"], led: "♪ ピンポンパンポーン ↓", say: "おわりのチャイム（ピンポンパンポーン）", notes: [5, 0, -3, -7], c: "#7fd0f5" },
];

/**
 * お知らせ（このページのために書いた、放送ごっこの文）。name はボタンの字（まとまりごとに折る）。
 * あの日の本当のこと（売り切れ・時間など）や、人の名前は書かない。数と単位のあいだは  （折り返さない空白）
 */
const ANNS: readonly { id: string; name: readonly string[]; text: string }[] = [
  { id: "hello", name: ["こんにちは"], text: "こんにちは。こちらは、ひみつの放送局です。" },
  { id: "show", name: ["白紙の", "演出"], text: "まもなく、白紙の演出が はじまります。" },
  { id: "note", name: ["まいごの", "音符"], text: "まいごの音符を さがしています。見つけた方は、オルゴールまで。" },
  { id: "sky", name: ["きょうの", "天気"], text: "本日は 晴れのち 夢中。ところにより 絵の具が ふるでしょう。" },
  { id: "bandana", name: ["白い", "バンダナ"], text: "白いバンダナの みなさん、きょうも 夢中ですか？" },
  { id: "lost", name: ["落とし物"], text: "落とし物の お知らせです。ピンク色の「わくわく」を 1 つ、おあずかりしています。" },
  { id: "call", name: ["お呼び", "出し"], text: "お呼び出しです。夢中に なっている あなた、そのまま 夢中で いてください。" },
  { id: "rest", name: ["ひと休み"], text: "ここで ひと休み。お水を のんで、大きく のびを しましょう。" },
  { id: "rank", name: ["ランキング"], text: "きょうの 夢中ランキング。第 1 位は… この画面を 見ている、あなたです！" },
  { id: "hall", name: ["ろうか", "では"], text: "ろうかは 歩いて、夢中は 全力で。" },
  { id: "thanks", name: ["ありがとう"], text: "このページに 来てくれて、ありがとう！ また 遊びに きてね。" },
  { id: "bye", name: ["おしまい"], text: "これで、ひみつの放送を おわります。" },
];

type SfxId = "clap" | "fanfare" | "roll" | "pinpon" | "buzz" | "chan";
/** こうかおん（ms は流しているあいだ：ランプ・掲示板） */
const SFX: readonly { id: SfxId; name: readonly string[]; sub: string; led: string; c: string; ms: number }[] = [
  { id: "clap", name: ["拍手"], sub: "パチパチ", led: "パチパチパチ…！", c: DYES[7], ms: 2600 },
  { id: "fanfare", name: ["ファン", "ファーレ"], sub: "パンパカパーン", led: "パンパカパーン！", c: DYES[2], ms: 1900 },
  { id: "roll", name: ["ドラム", "ロール"], sub: "ドロロ…ジャーン", led: "ドロロロロ… ジャーン！", c: DYES[6], ms: 3300 },
  { id: "pinpon", name: ["ピンポーン"], sub: "せいかい！", led: "ピンポーン！ せいかい！", c: DYES[4], ms: 1500 },
  { id: "buzz", name: ["ブッブー"], sub: "ざんねん…", led: "ブッブー… ざんねん！", c: DYES[5], ms: 1000 },
  { id: "chan", name: ["ちゃんちゃん"], sub: "おしまいの音", led: "ちゃんちゃん♪", c: DYES[3], ms: 900 },
];

/** チャイムを流しているあいだ（ランプ・掲示板・BGM を小さくする） */
const CHIME_MS = 3000;
/** はじまりのチャイムから、おわりのチャイムまで（ひみつ「放送のおやくそく」） */
const PROMISE_MS = 90_000;
/** BGM は 3 分で止める */
const BGM_MAX = 180_000;
/** BGM の音の大きさ（つまみ。0〜100）のはじめ */
const VOL0 = 60;
/** チャイム・お知らせのあいだの BGM の大きさ（いつもの何割） */
const DUCK = 0.28;
/** 掲示板の字が流れるはやさ（1 秒に何 px。広い掲示板は、もう少しはやく） */
const LED_SPEED = 110;
/** 何も流していないときの掲示板 */
const LED_IDLE = "ボタンを押すと、放送が始まります";
const LED_IDLE_COLOR = "#f39a2b";

/** お知らせを読む長さの見当（ミリ秒。1 秒に 6 字くらい）。音を出さないときは、この長さだけ流す */
const readMs = (text: string) => Math.round(text.length * 165 + 900);

/* ───── 音を作る（Web Audio）。音の通り道は makeBus()（ページ全体の大きさの調整を通る） ───── */

type Ctx = BaseAudioContext;
type Wave = "triangle" | "square" | "sine" | "sawtooth" | "p25" | "p12";
type Drum = "kick" | "taiko" | "snare" | "rim" | "hat" | "shaker" | "kane";

const C5 = 523.25;
const hz = (n: number) => C5 * 2 ** (n / 12);

/** 雑音（1 秒ぶん。拍手・太鼓・シンバルに使う） */
const noiseCache = new WeakMap<Ctx, AudioBuffer>();
function noiseOf(ctx: Ctx) {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

/** 細い四角の波（ファミコンのような音。duty は山の幅） */
const pulseCache = new WeakMap<Ctx, Map<number, PeriodicWave>>();
function pulseOf(ctx: Ctx, duty: number) {
  let m = pulseCache.get(ctx);
  if (!m) {
    m = new Map();
    pulseCache.set(ctx, m);
  }
  let w = m.get(duty);
  if (!w) {
    const N = 48;
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    for (let i = 1; i < N; i++) re[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty);
    w = ctx.createPeriodicWave(re, im);
    m.set(duty, w);
  }
  return w;
}

function osc(ctx: Ctx, wave: Wave, f: number, t: number) {
  const o = ctx.createOscillator();
  if (wave === "p25" || wave === "p12") o.setPeriodicWave(pulseOf(ctx, wave === "p25" ? 0.25 : 0.125));
  else o.type = wave;
  o.frequency.setValueAtTime(f, t);
  return o;
}

/** 1 つの音（len は秒。sus はのびているあいだの強さ（はじめの何割）。vib はゆれ（セント）） */
function note(ctx: Ctx, out: AudioNode, wave: Wave, n: number, t: number, len: number, peak: number, opt: { a?: number; sus?: number; vib?: number } = {}) {
  const a = opt.a ?? 0.006;
  const sus = opt.sus ?? 0.7;
  const rel = Math.min(0.06, len * 0.3);
  const o = osc(ctx, wave, hz(n), t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.linearRampToValueAtTime(peak * sus, t + Math.max(a + 0.005, len - rel));
  g.gain.linearRampToValueAtTime(0, t + len);
  o.connect(g);
  g.connect(out);
  // 長い音は、少しおくれて ゆらす（笛のように）
  if (opt.vib && len > 0.3) {
    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(5.5, t);
    const d = ctx.createGain();
    d.gain.setValueAtTime(0, t);
    d.gain.linearRampToValueAtTime(opt.vib, t + Math.min(0.35, len * 0.6));
    lfo.connect(d);
    d.connect(o.detune);
    lfo.start(t);
    lfo.stop(t + len + 0.03);
  }
  o.start(t);
  o.stop(t + len + 0.03);
}

/** 雑音を、こして鳴らす（attack 秒で立ち上がり、dur 秒で消える） */
function noise(ctx: Ctx, out: AudioNode, t: number, dur: number, peak: number, type: BiquadFilterType, freq: number, q = 1, attack = 0) {
  const s = ctx.createBufferSource();
  s.buffer = noiseOf(ctx);
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.setValueAtTime(q, t);
  const g = ctx.createGain();
  const p = Math.max(0.001, peak);
  if (attack > 0) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(p, t + attack);
  } else g.gain.setValueAtTime(p, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
  s.connect(f);
  f.connect(g);
  g.connect(out);
  s.start(t, Math.random() * 0.9);
  s.stop(t + attack + dur + 0.03);
}

/** 高さがすっと下がる音（太鼓の胴） */
function thump(ctx: Ctx, out: AudioNode, t: number, from: number, to: number, dur: number, peak: number) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.max(0.001, peak), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
}

/** 打楽器（v は強さ） */
function drum(ctx: Ctx, out: AudioNode, kind: Drum, t: number, v: number) {
  switch (kind) {
    case "kick": // ドン（小さなスピーカーでも聞こえるよう、はじめに「コッ」も）
      thump(ctx, out, t, 150, 48, 0.2, 0.5 * v);
      noise(ctx, out, t, 0.02, 0.07 * v, "lowpass", 2400);
      break;
    case "taiko": // 和太鼓のドン
      thump(ctx, out, t, 125, 68, 0.42, 0.62 * v);
      noise(ctx, out, t, 0.06, 0.1 * v, "lowpass", 700);
      break;
    case "snare":
      noise(ctx, out, t, 0.12, 0.2 * v, "bandpass", 1900, 0.7);
      thump(ctx, out, t, 220, 160, 0.08, 0.16 * v);
      break;
    case "rim": // カッ
      noise(ctx, out, t, 0.03, 0.18 * v, "bandpass", 3300, 2.5);
      break;
    case "hat":
      noise(ctx, out, t, 0.035, 0.08 * v, "highpass", 7500);
      break;
    case "shaker": // シャッ
      noise(ctx, out, t, 0.05, 0.05 * v, "highpass", 5500, 0.8, 0.018);
      break;
    case "kane": // 祭りの鉦（チキチン）
      note(ctx, out, "square", 22, t, 0.07, 0.022 * v, { a: 0.002, sus: 0.2 });
      note(ctx, out, "square", 28.6, t, 0.05, 0.016 * v, { a: 0.002, sus: 0.2 });
      noise(ctx, out, t, 0.03, 0.04 * v, "highpass", 6000);
      break;
  }
}

/** チャイムの 1 音（鉄琴のように：澄んだ音に、すぐ消える高い音と、ゆっくりした ゆれ） */
function bar(ctx: Ctx, out: AudioNode, n: number, t: number, v: number, len: number) {
  const f = hz(n);
  const g = ctx.createGain();
  g.gain.setValueAtTime(1, t);
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(4.6, t);
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0.1, t);
  lfo.connect(depth);
  depth.connect(g.gain);
  g.connect(out);
  const part = (mul: number, peak: number, decay: number) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f * mul, t);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(peak * v, t + 0.005);
    e.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(e);
    e.connect(g);
    o.start(t);
    o.stop(t + decay + 0.03);
  };
  part(1, 0.34, len);
  part(2, 0.05, len * 0.35);
  part(4, 0.07, 0.3);
  lfo.start(t);
  lfo.stop(t + len + 0.03);
}

/** 金管（ファンファーレ。のこぎりの波を、明るさを動かしながら通す） */
function brass(ctx: Ctx, out: AudioNode, n: number, t: number, len: number, v: number) {
  const f = hz(n);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.setValueAtTime(1.1, t);
  lp.frequency.setValueAtTime(f * 1.4, t);
  lp.frequency.linearRampToValueAtTime(f * 6, t + 0.05);
  lp.frequency.linearRampToValueAtTime(f * 3, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.1 * v, t + 0.03);
  g.gain.linearRampToValueAtTime(0.075 * v, t + Math.max(0.05, len - 0.04));
  g.gain.linearRampToValueAtTime(0, t + len + 0.08);
  lp.connect(g);
  g.connect(out);
  for (const det of [-7, 7]) {
    const o = osc(ctx, "sawtooth", f, t);
    o.detune.setValueAtTime(det, t);
    o.connect(lp);
    o.start(t);
    o.stop(t + len + 0.1);
  }
}

/** シンバル（ジャーン） */
function crash(ctx: Ctx, out: AudioNode, t: number, v: number) {
  noise(ctx, out, t, 1.7, 0.2 * v, "highpass", 4200, 0.7);
  noise(ctx, out, t, 0.9, 0.08 * v, "bandpass", 7800, 0.9);
}

/** きらっ（放送のおやくそくが できたとき） */
function sparkle(ctx: Ctx, out: AudioNode, t: number) {
  [12, 16, 19, 24, 28].forEach((n, i) => note(ctx, out, "p25", n, t + i * 0.07, 0.16, 0.04, { sus: 0.4 }));
}

/** 1 回きりの音（t は鳴らしはじめ。AudioContext の時刻） */
type Shot = (ctx: Ctx, out: AudioNode, t: number) => void;

/** チャイム（4 つの音を 0.42 秒ずつ。さいごの音は長く） */
const chimeOf =
  (notes: readonly number[], yay: boolean): Shot =>
  (ctx, out, t) => {
    notes.forEach((n, i) => bar(ctx, out, n, t + i * 0.42, 0.95, i === notes.length - 1 ? 2.6 : 1.5));
    if (yay) sparkle(ctx, out, t + 2.1);
  };

const SFX_PLAY: Record<SfxId, Shot> = {
  // パチパチ：手をたたく音を、左右に散らして 40 こほど（はじめと終わりは少なく）。うしろに、ざわざわ
  clap(ctx, out, t) {
    noise(ctx, out, t, 2.3, 0.04, "bandpass", 1400, 0.5, 0.35);
    for (let i = 0; i < 42; i++) {
      const at = Math.random() * 2.3;
      const env = Math.max(0.15, Math.min(1, at / 0.35, (2.5 - at) / 0.8));
      const p = 0.16 * env * (0.55 + Math.random() * 0.45);
      const f = 1000 + Math.random() * 1300;
      let to: AudioNode = out;
      if (typeof ctx.createStereoPanner === "function") {
        const pan = ctx.createStereoPanner();
        pan.pan.setValueAtTime(Math.random() * 1.6 - 0.8, t);
        pan.connect(out);
        to = pan;
      }
      noise(ctx, to, t + at, 0.06 + Math.random() * 0.04, p, "bandpass", f, 1.1);
      noise(ctx, to, t + at + 0.009, 0.05, p * 0.55, "bandpass", f * 1.2, 1.1);
    }
  },
  // パンパカパーン（ソ・ソソ・ド〜。下に小太鼓、さいごにシンバル）
  fanfare(ctx, out, t) {
    const hits: [number, number][] = [
      [0, 0.14],
      [0.21, 0.07],
      [0.3, 0.07],
    ];
    for (const [at, len] of hits) {
      brass(ctx, out, -5, t + at, len, 1);
      brass(ctx, out, -1, t + at, len, 0.6);
      drum(ctx, out, "snare", t + at, 0.6);
    }
    for (const n of [-12, 0, 4, 7]) brass(ctx, out, n, t + 0.42, 1.15, n === 0 ? 1 : 0.75);
    drum(ctx, out, "kick", t + 0.42, 1);
    crash(ctx, out, t + 0.42, 0.8);
  },
  // ドロロロ…（だんだん強く）ジャーン！
  roll(ctx, out, t) {
    const n = 34;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      noise(ctx, out, t + i * 0.047, 0.06, 0.04 + 0.2 * k * k, "bandpass", 2300, 0.8);
    }
    const j = t + n * 0.047 + 0.02;
    drum(ctx, out, "kick", j, 1);
    crash(ctx, out, j, 1.2);
    for (const m of [-12, -5, 0, 4, 7]) brass(ctx, out, m, j, 1.3, m === 0 ? 1 : 0.7);
  },
  // ピンポーン（せいかい）：高い音から、下の音へ。さいごに、きらっ
  pinpon(ctx, out, t) {
    bar(ctx, out, 16, t, 1, 0.9);
    bar(ctx, out, 12, t + 0.22, 1, 1.4);
    [19, 24, 28].forEach((m, i) => note(ctx, out, "p25", m, t + 0.62 + i * 0.06, 0.12, 0.03, { sus: 0.4 }));
  },
  // ブッブー（ざんねん）：低い、にごった音を 2 回
  buzz(ctx, out, t) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1500, t);
    lp.connect(out);
    const part = (at: number, len: number) => {
      for (const [f, w, p] of [
        [150, "square", 0.07],
        [151.6, "sawtooth", 0.06],
        [75, "square", 0.05],
      ] as const) {
        const o = osc(ctx, w, f, t + at);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t + at);
        g.gain.linearRampToValueAtTime(p, t + at + 0.01);
        g.gain.setValueAtTime(p, t + at + len - 0.02);
        g.gain.linearRampToValueAtTime(0, t + at + len);
        o.connect(g);
        g.connect(lp);
        o.start(t + at);
        o.stop(t + at + len + 0.02);
      }
    };
    part(0, 0.16);
    part(0.25, 0.58);
  },
  // ちゃんちゃん（ソシレ → ドミソ。みじかく）
  chan(ctx, out, t) {
    for (const n of [-5, -1, 2]) note(ctx, out, "p25", n, t, 0.11, 0.05, { sus: 0.6 });
    note(ctx, out, "triangle", -17, t, 0.11, 0.22);
    for (const n of [0, 4, 7]) note(ctx, out, "p25", n, t + 0.2, 0.16, 0.05, { sus: 0.6 });
    note(ctx, out, "triangle", -12, t + 0.2, 0.16, 0.22);
    drum(ctx, out, "snare", t + 0.2, 0.5);
  },
};

/* ───── BGM（このページのために作った曲。ピコピコの音） ───── */

type TrackId = "nonbiri" | "matsuri" | "yuyake";
/** 1 周ごとに、主旋律の音色を変える（oct は何半音上げるか） */
type Voice = { wave: Wave; oct: number; v: number; vib?: number };
type SongDef = {
  id: TrackId;
  name: string;
  c: string;
  bpm: number;
  /** 1 小節の 16 分音符の数（4 拍子は 16、3 拍子は 12） */
  bar: number;
  /** 主旋律（音の名前:長さ。長さは 16 分音符いくつぶん、なければ 2＝8 分音符。R は休み。| は小節の区切り（読みやすさのため）） */
  lead: string;
  /** 小節ごとの和音（「Dm,G」は、小節の前半と後半） */
  chords: string[];
  /** 低い音（1 小節ぶん。R 根音・F 5 度上・O 1 オクターブ上・- そこで切る・. のばす） */
  bass: string;
  /** 和音のきざみ（c で和音・- で切る） */
  comp: string;
  compWave: Wave;
  compV: number;
  /** 打楽器（1 小節ぶん。X 強く・x 弱く） */
  drums: Partial<Record<Drum, string>>;
  /** さいごの小節だけの打楽器（おかず） */
  fill?: Partial<Record<Drum, string>>;
  voices: Voice[];
};

const SONG_DEFS: SongDef[] = [
  {
    // のんびり：ゆっくり歩くような、ハ長調。ベースが 1・3 拍、和音が 2・4 拍
    id: "nonbiri",
    name: "のんびり",
    c: "#5fbe85",
    bpm: 92,
    bar: 16,
    lead: "E5:4 G5 E5 D5:4 C5:4 | E5:6 A4 C5:8 | F5:4 A5 F5 E5:4 D5:4 | D5:6 G4 B4:4 D5:4 | E5:4 G5 C6 B5:4 G5:4 | A5:6 G5 E5:8 | F5:4 E5 D5 B4:4 D5:4 | C5:12 R:4",
    chords: ["C", "Am", "F", "G", "C", "Am", "Dm,G", "C"],
    bass: "R...-...F...-...",
    comp: "....c.-.....c.-.",
    compWave: "p25",
    compV: 0.022,
    drums: { kick: "x.......x.......", shaker: "..x...x...x...x." },
    voices: [
      { wave: "triangle", oct: 0, v: 0.26, vib: 7 },
      { wave: "p25", oct: 0, v: 0.075, vib: 5 },
    ],
  },
  {
    // おまつり：はやい 5 つの音の旋律（ドレミソラ）に、和太鼓のドン・鉦のチキチン。2 周目は、笛のように 1 オクターブ上
    id: "matsuri",
    name: "おまつり",
    c: "#e2453c",
    bpm: 138,
    bar: 16,
    lead: "G5 A5 C6:4 A5 G5 E5:4 | G5 E5 D5 E5 G5:8 | A5 C6 D6:4 C6 A5 G5:4 | E5 G5 A5 G5 E5:4 D5:4 | C5 D5 E5:4 G5 E5 D5:4 | D5 E5 G5:4 A5 G5 D5:4 | A5 G5 A5 C6 D6 C6 A5 G5 | C6:4 R G5 C6:4 R:4",
    chords: ["C", "C", "F", "C", "Am", "G", "F,G", "C"],
    bass: "R-O-R-O-R-O-F-O-",
    comp: "..c-..c-..c-..c-",
    compWave: "square",
    compV: 0.014,
    drums: { taiko: "X.....x.X.......", kane: "x.xxx.xxx.xxx.xx", rim: "....x.......x..." },
    fill: { taiko: "X.....x.X.x.X.X.", kane: "x.xxx.xxx.......", rim: "................" },
    voices: [
      { wave: "p25", oct: 0, v: 0.085 },
      { wave: "triangle", oct: 12, v: 0.2, vib: 10 },
    ],
  },
  {
    // ゆうやけ：3 拍子のゆったりした曲（ズン・チャッ・チャッ）。なつかしい感じに
    id: "yuyake",
    name: "ゆうやけ",
    c: "#f39a2b",
    bpm: 100,
    bar: 12,
    lead: "E5:4 G5:4 C6:4 | B5:4 A5:8 | A5:4 G5:4 F5:4 | E5:4 D5:8 | E5:4 G5:4 B5:4 | C6:6 B5 A5:4 | A5:4 F5:4 D5:4 | G5:4 F5:4 D5:4",
    chords: ["C", "Am", "F", "G", "Em", "Am", "Dm", "G7"],
    bass: "R...-.......",
    comp: "....c..-c..-",
    compWave: "p25",
    compV: 0.018,
    drums: { kick: "x...........", shaker: "....x...x..." },
    voices: [
      { wave: "triangle", oct: 0, v: 0.26, vib: 9 },
      { wave: "p12", oct: 0, v: 0.065, vib: 6 },
    ],
  },
];

const NOTE_AT: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 音の名前（"E5"・"Bb4"・"C#6"）を、ド（C5）から何半音か に */
function pitchOf(name: string) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) return 0;
  return NOTE_AT[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 5) * 12;
}
/** 楽譜の字を、音の並びに（t は始まりから何番目の 16 分音符か） */
function scoreOf(src: string) {
  const out: { t: number; n: number; len: number }[] = [];
  let t = 0;
  for (const tok of src.split(/\s+/)) {
    if (!tok || tok === "|") continue;
    const [name, l] = tok.split(":");
    const len = l ? Number(l) : 2;
    if (name !== "R") out.push({ t, n: pitchOf(name), len });
    t += len;
  }
  return out;
}
/** 和音（"C"・"Am"・"G7"）の、低い音（G2〜F3）と、きざむ音（D4〜C5 のあいだに集める） */
function chordOf(name: string) {
  const m = /^([A-G])(b?)(m?)(7?)$/.exec(name);
  const r = m ? NOTE_AT[m[1]] - (m[2] ? 1 : 0) : 0;
  const ints = [0, m?.[3] ? 3 : 4, 7, ...(m?.[4] ? [10] : [])];
  const bass = r - 24 > -19 ? r - 36 : r - 24;
  return { bass, tones: ints.map((i) => ((((r + i + 10) % 12) + 12) % 12) - 10) };
}
/** 1 小節の模様から、音を出す所と長さ（次の印まで） */
function runsOf(pat: string) {
  const out: { p: number; ch: string; len: number }[] = [];
  for (let p = 0; p < pat.length; p++) {
    const ch = pat[p];
    if (ch === "." || ch === "-") continue;
    let len = 1;
    while (p + len < pat.length && pat[p + len] === ".") len++;
    out.push({ p, ch, len });
  }
  return out;
}

type Ev = { k: "lead"; n: number; len: number } | { k: "bass"; n: number; len: number } | { k: "comp"; ns: number[]; len: number } | { k: "drum"; d: Drum; v: number };
type Song = { id: TrackId; name: string; c: string; sec: number; size: number; at: Ev[][]; voices: Voice[]; compWave: Wave; compV: number };

/** 曲を、16 分音符ごとの音の一覧にしておく（鳴らすときは、その拍の一覧を見るだけ） */
function compile(d: SongDef): Song {
  const size = d.chords.length * d.bar;
  const at: Ev[][] = Array.from({ length: size }, () => []);
  for (const e of scoreOf(d.lead)) at[e.t % size].push({ k: "lead", n: e.n, len: e.len });
  d.chords.forEach((name, b) => {
    const parts = name.split(",").map(chordOf);
    const chordAt = (p: number) => parts[Math.min(parts.length - 1, Math.floor((p / d.bar) * parts.length))];
    const base = b * d.bar;
    for (const r of runsOf(d.bass)) {
      const c = chordAt(r.p);
      // 小節のとちゅうで和音が変わったら、そこは根音
      const n = r.ch === "O" ? c.bass + 12 : r.ch === "F" && c === parts[0] ? c.bass + 7 : c.bass;
      at[base + r.p].push({ k: "bass", n, len: r.len });
    }
    for (const r of runsOf(d.comp)) at[base + r.p].push({ k: "comp", ns: chordAt(r.p).tones, len: r.len });
    const pats = b === d.chords.length - 1 && d.fill ? { ...d.drums, ...d.fill } : d.drums;
    for (const [kind, pat] of Object.entries(pats) as [Drum, string][]) {
      for (let p = 0; p < pat.length; p++) if (pat[p] !== ".") at[base + p].push({ k: "drum", d: kind, v: pat[p] === "X" ? 1 : 0.6 });
    }
  });
  return { id: d.id, name: d.name, c: d.c, sec: 60 / d.bpm / 4, size, at, voices: d.voices, compWave: d.compWave, compV: d.compV };
}

const SONGS = SONG_DEFS.map(compile);

/** 1 拍（16 分音符 1 つ）ぶんを鳴らす */
function playStep(ctx: Ctx, out: AudioNode, s: Song, step: number, loop: number, t: number) {
  const vo = s.voices[loop % s.voices.length];
  for (const e of s.at[step]) {
    if (e.k === "lead") note(ctx, out, vo.wave, e.n + vo.oct, t, e.len * s.sec * 0.92, vo.v, { sus: 0.75, vib: vo.vib });
    else if (e.k === "bass") {
      // 三角の波（ふつうのスピーカー）に、少しだけ四角の波（スマホの小さなスピーカーでも聞こえるように）
      note(ctx, out, "triangle", e.n, t, e.len * s.sec * 0.85, 0.3, { sus: 0.8 });
      note(ctx, out, "square", e.n, t, e.len * s.sec * 0.85, 0.03, { sus: 0.8 });
    } else if (e.k === "comp") for (const n of e.ns) note(ctx, out, s.compWave, n, t, e.len * s.sec * 0.8, s.compV, { sus: 0.5 });
    else drum(ctx, out, e.d, t, e.v);
  }
}

/** BGM を鳴らす係。止める・大きさ・小さくする（チャイムのあいだ） */
type Engine = { stop(): void; setVolume(v: number): void; setDuck(on: boolean): void };
const volGain = (v: number) => (Math.max(0, Math.min(100, v)) / 100) ** 1.6 * 1.1;
/** 音を先に予約しておく長さ（秒）。タイマーが少しおくれても、音の間がずれないように */
const AHEAD = 0.12;

/**
 * BGM を流す。［音を出す］がオフのあいだ・音が止まっているあいだ（iPhone で電話が来た など）は鳴らさずに待ち、
 * 鳴らせるようになったら続きから鳴らす（オンにした・もどってきた）
 */
function startEngine(s: Song, vol0: number, duck0: boolean): Engine {
  let bus: Bus | null = null;
  let mix: GainNode | null = null;
  let vol = vol0;
  let duck = duck0;
  let step = 0;
  let loop = 0;
  let next = 0;
  let iv = 0;
  const level = () => volGain(vol) * (duck ? DUCK : 1);
  const drop = () => {
    bus?.stop();
    bus = null;
    mix = null;
  };
  const tick = () => {
    if (!getSaved().sound || !audioReady()) return drop();
    try {
      if (!bus || !mix) {
        bus = makeBus();
        if (!bus) return;
        mix = bus.node.context.createGain();
        mix.gain.value = level();
        mix.connect(bus.node);
        next = bus.node.context.currentTime + 0.06;
      }
      const ctx = bus.node.context;
      // 大きくおくれたとき（画面が止まっていた など）は、まとめて鳴らさずに、いまから続ける
      if (next < ctx.currentTime - 0.2) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + AHEAD) {
        playStep(ctx, mix, s, step, loop, next);
        next += s.sec;
        if (++step >= s.size) {
          step = 0;
          loop++;
        }
      }
    } catch {
      // 音を作れないブラウザ：くり返しエラーにならないよう、そこで止める（ランプと掲示板は動く）
      window.clearInterval(iv);
      drop();
    }
  };
  iv = window.setInterval(tick, 25);
  tick();
  const ramp = (tc: number) => {
    if (mix) mix.gain.setTargetAtTime(level(), mix.context.currentTime, tc);
  };
  return {
    stop() {
      window.clearInterval(iv);
      drop();
    },
    setVolume(v) {
      vol = v;
      ramp(0.05);
    },
    setDuck(on) {
      if (on === duck) return;
      duck = on;
      // 小さくするのは すばやく、もどすのは ゆっくり（放送のように）
      ramp(on ? 0.06 : 0.35);
    },
  };
}

/* ───── 読み上げ（ブラウザの声） ───── */

const isJa = (v: SpeechSynthesisVoice) => /^ja([-_]|$)/i.test(v.lang);
const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined" ? window.speechSynthesis : null);
/** 読み上げられるか：ok（日本語の声がある・声の一覧が届く前）・none（日本語の声がない）・no（読み上げがない） */
type VoiceState = "ok" | "none" | "no";
function voiceState(): VoiceState {
  const ss = synth();
  if (!ss) return "no";
  try {
    const vs = ss.getVoices();
    return vs.length === 0 || vs.some(isJa) ? "ok" : "none";
  } catch {
    return "no";
  }
}
const serverVoice = (): VoiceState => "ok";
function subscribeVoices(f: () => void) {
  const ss = synth();
  if (!ss || typeof ss.addEventListener !== "function") return () => {};
  ss.addEventListener("voiceschanged", f);
  return () => ss.removeEventListener("voiceschanged", f);
}
/** 読み終わりの合図が届くよう、読んでいる文を持っておく（Chrome は、持っていないと とちゅうで捨てることがある） */
let speaking: SpeechSynthesisUtterance | null = null;
/** 日本語で読み上げる（前の文は止める）。読めないときは false */
function speak(text: string, done: () => void): boolean {
  const ss = synth();
  if (!ss) return false;
  try {
    const vs = ss.getVoices();
    const ja = vs.filter(isJa);
    // 日本語の声がないブラウザでは読まない（ほかの国の声で、おかしな読み方にならないように）
    if (vs.length > 0 && ja.length === 0) return false;
    ss.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/ /g, ""));
    u.lang = "ja-JP";
    const v = ja.find((x) => x.localService) ?? ja[0];
    if (v) u.voice = v;
    u.rate = 0.95;
    // 読み終わった・止めた（次のお知らせで止めたときも）：ランプを消して BGM をもどす
    const end = () => {
      if (speaking === u) speaking = null;
      done();
    };
    u.onend = end;
    u.onerror = end;
    speaking = u;
    ss.speak(u);
    return true;
  } catch {
    return false;
  }
}
/** 読み上げを止める（このページが読んでいるときだけ） */
function hush() {
  if (!speaking) return;
  speaking = null;
  try {
    synth()?.cancel();
  } catch {
    /* 止められなくても、ほかは止める */
  }
}

/** 音を出さない設定で押したときの知らせ（ページを開いているあいだに 1 回だけ） */
let mutedTold = false;
function tellMuted() {
  if (mutedTold) return;
  mutedTold = true;
  emit({ type: "toast", title: "いまは音が出ません", sub: "［音を出す］をオンにすると、チャイムや BGM が鳴ります", color: "#7fd0f5" });
}

/** 放送のおやくそく：stage 0 はじめる前・1 はじまりのチャイムを流した・2 そのあとにお知らせも（at は、はじまりのチャイムの時刻） */
const promise = { stage: 0, at: 0 };
/** はじまりのチャイム → お知らせ（どれでも）→ おわりのチャイム（90 秒のうち）。おわりのチャイムで、できたか を返す（押したときだけ呼ぶ） */
function stepPromise(kind: "start" | "ann" | "end") {
  const now = performance.now();
  if (kind === "start") {
    promise.stage = 1;
    promise.at = now;
    return false;
  }
  if (promise.stage === 0 || now - promise.at > PROMISE_MS) {
    promise.stage = 0;
    return false;
  }
  if (kind === "ann") {
    promise.stage = 2;
    return false;
  }
  const ok = promise.stage === 2;
  promise.stage = 0;
  return ok;
}

/* ───── ドット絵 ───── */

/** 卓の上のマイク（c は放送中の小さなランプ。CSS の color で光る） */
const MIC = [
  "...kkkkk...",
  "..kwlwlwk..",
  "..klwlwlk..",
  "..kwlwlwk..",
  "..klwlwlk..",
  "..kwlwlwk..",
  "...kkkkk...",
  "....kmk....",
  "....kmk....",
  "....kmk....",
  "....kmk....",
  ".kkkkkkkkk.",
  "kmmmcccmmmk",
  "kkkkkkkkkkk",
];

/** ボタンの字（まとまりごとに折る） */
function Label({ parts }: { parts: readonly string[] }) {
  return (
    <span className="hs-bc-pad-t">
      {parts.map((p) => (
        <span key={p} className="keep">
          {p}
        </span>
      ))}
    </span>
  );
}

type Msg = { id: number; text: string; c: string; ms: number };
type Air = { timer: number; duck: boolean };

export function SecretRadio() {
  const { sound } = useSaved();
  const voice = useSyncExternalStore(subscribeVoices, voiceState, serverVoice);
  /** 掲示板の字（id は押すたびに変わる。押すたびに、はじめから流す） */
  const [msg, setMsg] = useState<Msg | null>(null);
  /** 流れ終わった字の id（そのあとは、止めて見せる） */
  const [stillId, setStillId] = useState(-1);
  /** 流している 1 回きりの音（チャイム・お知らせ・こうかおん）の数。BGM とあわせて、ランプがつく */
  const [live, setLive] = useState(0);
  /** いちばん新しく押したボタン（流しているあいだ光る。tok で、どの 1 回かを見分ける） */
  const [lit, setLit] = useState<{ pad: string; tok: number } | null>(null);
  const [bgm, setBgm] = useState<TrackId | null>(null);
  const [vol, setVol] = useState(VOL0);
  const [said, setSaid] = useState({ text: "", n: 0 });
  /** 音を出さないで押したとき、案内を光らせる（押すたびに、はじめから） */
  const [nudge, setNudge] = useState(0);
  /** 放送のおやくそくが できた回数（ランプのまわりに、きらっ） */
  const [yay, setYay] = useState(0);
  const ledRef = useRef<HTMLDivElement>(null);
  const ledTextRef = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const bgmTimer = useRef(0);
  const airRef = useRef(new Map<number, Air>());
  const busesRef = useRef(new Map<Bus, number>());
  const tokSeq = useRef(0);
  const msgSeq = useRef(0);

  // 止める：ほかのタブやアプリへ移ったとき・白紙の演出や夢中リズムが始まったとき・ページを離れるとき
  useEffect(() => {
    const air = airRef.current;
    const buses = busesRef.current;
    const silence = () => {
      engineRef.current?.stop();
      engineRef.current = null;
      window.clearTimeout(bgmTimer.current);
      air.forEach((a) => window.clearTimeout(a.timer));
      air.clear();
      buses.forEach((t, b) => {
        window.clearTimeout(t);
        b.stop();
      });
      buses.clear();
      hush();
    };
    const halt = () => {
      silence();
      setBgm(null);
      setLive(0);
      setLit(null);
    };
    const onVis = () => {
      if (document.hidden) halt();
    };
    const off = on((e) => {
      if (e.type === "play") halt();
    });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener(RHYTHM_PLAY_EVENT, halt);
    // 声の一覧を読みこんでおく（Chrome は、はじめは空で、あとから届く）
    try {
      synth()?.getVoices();
    } catch {
      /* 読み上げがなくても遊べる */
    }
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(RHYTHM_PLAY_EVENT, halt);
      silence();
    };
  }, []);

  // ［音を出す］をオフにしたら、読み上げと、鳴っているチャイム・こうかおんも止める（BGM は鳴らさずに待つ。startEngine）
  useEffect(() => {
    if (sound) return;
    const buses = busesRef.current;
    buses.forEach((t, b) => {
      window.clearTimeout(t);
      b.stop();
    });
    buses.clear();
    hush();
  }, [sound]);

  // 掲示板：字を右から左へ流す（流し終わったら、止めて見せる）。動きを減らす設定では流さない（CSS で止めて見せる）
  useEffect(() => {
    const el = ledTextRef.current;
    const box = ledRef.current;
    if (!msg || !el || !box) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = msg.id;
    if (typeof el.animate !== "function") {
      const t = window.setTimeout(() => setStillId(id), 0);
      return () => window.clearTimeout(t);
    }
    // 字の箱は、左に掲示板の幅ぶんの余白がある（右のはしの外から出てくる）。箱の幅ぶん左へ動かすと、左のはしの外へ消える
    const pass = (el.offsetWidth / Math.max(LED_SPEED, box.clientWidth / 5)) * 1000;
    const anim = el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-100%)" }], {
      duration: pass,
      iterations: Math.max(1, Math.ceil(msg.ms / pass)),
      easing: "linear",
    });
    anim.onfinish = () => setStillId(id);
    return () => {
      anim.onfinish = null;
      anim.cancel();
    };
  }, [msg]);

  const onAir = bgm !== null || live > 0;
  const still = !msg || stillId === msg.id;

  /* ───── 押したときの共通のこと ───── */

  /** 掲示板に出す（読み上げ用の所にも。sr は読み上げ用の文）。ms は流しているあいだ（字が流れる回数を決める） */
  const show = (text: string, c: string, ms: number, sr = text) => {
    setMsg({ id: ++msgSeq.current, text, c, ms });
    setSaid((s) => ({ text: sr, n: s.n + 1 }));
  };

  /** チャイム・お知らせを流しているか（BGM を小さくする） */
  const ducking = () => {
    let d = false;
    airRef.current.forEach((a) => {
      if (a.duck) d = true;
    });
    return d;
  };
  /** BGM の大きさと、ランプを合わせる */
  const sync = () => {
    engineRef.current?.setDuck(ducking());
    setLive(airRef.current.size);
  };
  const finish = (tok: number) => {
    const a = airRef.current.get(tok);
    if (!a) return;
    window.clearTimeout(a.timer);
    airRef.current.delete(tok);
    setLit((l) => (l?.tok === tok ? null : l));
    sync();
  };
  /** 流しはじめる（ms たったら終わり。早く終わるときは finish） */
  const begin = (pad: string, ms: number, duck: boolean) => {
    const tok = ++tokSeq.current;
    airRef.current.set(tok, { timer: window.setTimeout(() => finish(tok), ms), duck });
    setLit({ pad, tok });
    sync();
    return tok;
  };
  /** 終わる時刻を、のばす（読み上げが始まったとき） */
  const extend = (tok: number, ms: number) => {
    const a = airRef.current.get(tok);
    if (!a) return;
    window.clearTimeout(a.timer);
    airRef.current.set(tok, { ...a, timer: window.setTimeout(() => finish(tok), ms) });
  };

  /** 1 回きりの音を鳴らす（音を出す設定のときだけ）。ms のあとに、音の通り道を片づける */
  const playShot = (fn: Shot, ms: number) => {
    if (!getSaved().sound) return;
    const bus = makeBus();
    if (!bus) return;
    try {
      fn(bus.node.context, bus.node, bus.node.context.currentTime + 0.03);
    } catch {
      /* 音を作れないブラウザでも、ランプと掲示板は動く */
    }
    const t = window.setTimeout(() => {
      busesRef.current.delete(bus);
      bus.stop();
    }, ms);
    busesRef.current.set(bus, t);
  };

  /** 押したときに、いつもすること（音の用意・きょうのおねがい・音を出さない人への案内） */
  const pressed = () => {
    primeAudio();
    track("radio");
    if (getSaved().sound) return;
    setNudge((n) => n + 1);
    tellMuted();
  };

  /* ───── ボタン ───── */

  const pressChime = (c: (typeof CHIMES)[number]) => {
    pressed();
    const ok = stepPromise(c.id);
    playShot(chimeOf(c.notes, ok), 4800);
    begin(c.id, CHIME_MS, true);
    if (!ok) return show(c.led, c.c, CHIME_MS, c.say);
    unlock("onair");
    setYay((n) => n + 1);
    show(`${c.led}　放送、おつかれさまでした！`, c.c, CHIME_MS + 2000, `${c.say}。放送、おつかれさまでした！`);
  };

  const pressAnn = (a: (typeof ANNS)[number], i: number) => {
    pressed();
    stepPromise("ann");
    const ms = readMs(a.text);
    const tok = begin(a.id, ms, true);
    // 読み上げ（音を出す設定のときだけ）。読み終わったら、ランプを消して BGM をもどす
    if (getSaved().sound && speak(a.text, () => finish(tok))) extend(tok, ms * 2 + 4000);
    show(a.text, DYES[i % DYES.length], ms, `お知らせ：${a.text}`);
  };

  const pressSfx = (s: (typeof SFX)[number]) => {
    pressed();
    playShot(SFX_PLAY[s.id], s.ms + 2200);
    begin(s.id, s.ms, false);
    show(s.led, s.c, s.ms, `${s.name.join("")}（${s.led}）`);
  };

  const stopBgm = (why: string) => {
    engineRef.current?.stop();
    engineRef.current = null;
    window.clearTimeout(bgmTimer.current);
    setBgm(null);
    show(why, LED_IDLE_COLOR, 0);
  };

  const toggleBgm = (s: Song) => {
    if (bgm === s.id) return stopBgm("BGM を止めました");
    pressed();
    engineRef.current?.stop();
    engineRef.current = startEngine(s, vol, ducking());
    window.clearTimeout(bgmTimer.current);
    bgmTimer.current = window.setTimeout(() => {
      // 3 分たった：止める（流しっぱなしにならないように）
      const heard = getSaved().sound;
      stopBgm("BGM を止めました（3 分たったので）");
      if (heard) emit({ type: "toast", title: "BGM を止めました", sub: "3 分たったので、ひと休み。また押すと流れます" });
    }, BGM_MAX);
    setBgm(s.id);
    show(`♪ BGM「${s.name}」`, s.c, 0, `BGM「${s.name}」を流しています`);
  };

  const changeVol = (v: number) => {
    setVol(v);
    engineRef.current?.setVolume(v);
  };

  return (
    <section className="hm-sec hs-bc" aria-labelledby="hs-bc-h">
      <div className="hm-wrap">
        <h2 id="hs-bc-h" className="hm-h2 px-title">
          ひみつの放送局
        </h2>
        <p className="hm-lead">
          <span className="keep">あの日、館内に BGM と</span>
          <span className="keep">お知らせを流していた放送局。</span>
          <span className="keep">ボタンを押して、</span>
          <span className="keep">放送してみよう。</span>
        </p>

        <div className="hs-bc-bar">
          <SoundSwitch />
          <p key={nudge} className={`hs-bc-note${sound ? "" : " is-off"}${nudge ? " is-nudge" : ""}`}>
            {!sound ? (
              <>
                <span className="keep">いまは音が出ません。</span>
                <span className="keep">［音を出す］をオンにすると、</span>
                <span className="keep">チャイムや BGM が鳴って、</span>
                <span className="keep">お知らせを読み上げます。</span>
              </>
            ) : voice === "ok" ? (
              <>
                <span className="keep">お知らせは、</span>
                <span className="keep">ブラウザの声で読み上げます。</span>
              </>
            ) : (
              <>
                <span className="keep">このブラウザでは、</span>
                <span className="keep">お知らせを読み上げられません</span>
                <span className="keep">（字で流れます）。</span>
              </>
            )}
          </p>
        </div>

        <div className={onAir ? "hs-bc-desk is-air" : "hs-bc-desk"}>
          {/* 卓の上のマイク（放送中は、根もとのランプが赤く光る。飾り） */}
          <Pixels rows={MIC} size={33} className="hs-bc-mic" />

          {/* 上の段：ON AIR のランプと電光掲示板（読み上げは、下の aria-live の所で伝える） */}
          <div className="hs-bc-bridge" aria-hidden="true">
            <div className="hs-bc-lamp">
              <span className="hs-bc-lamp-t">ON AIR</span>
              <span className="hs-bc-vu">
                {DYES.map((c, i) => (
                  <i key={c} style={{ "--c": c, "--i": i } as CSSProperties} />
                ))}
              </span>
              {!sound && <span className="hs-bc-mute">音なし</span>}
              {yay > 0 && (
                <span key={yay} className="hs-bc-yay">
                  <Sprite name="sparkle" size={18} />
                  <Sprite name="sparkle" size={13} />
                  <Sprite name="sparkle" size={18} />
                </span>
              )}
            </div>
            <div ref={ledRef} className={still ? "hs-bc-led is-still" : "hs-bc-led"} style={{ "--led": msg?.c ?? LED_IDLE_COLOR } as CSSProperties}>
              <span ref={ledTextRef} key={msg?.id ?? 0} className="hs-bc-led-t" data-still={still ? "" : undefined}>
                {msg?.text ?? LED_IDLE}
              </span>
            </div>
          </div>

          <div className="hs-bc-panel">
            <div className="hs-bc-grp hs-bc-grp--chime">
              <h3 className="hs-bc-gh">チャイム</h3>
              <div className="hs-bc-pads">
                {CHIMES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="hs-bc-pad hs-bc-pad--big"
                    style={{ "--c": c.c } as CSSProperties}
                    data-on={lit?.pad === c.id ? "" : undefined}
                    onClick={() => pressChime(c)}
                  >
                    <span className="hs-bc-steps" data-dir={c.id === "start" ? "up" : "down"} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                    <Label parts={c.name} />
                    <span className="hs-bc-pad-s">
                      <span className="keep">ピンポン</span>
                      <span className="keep">パンポーン</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="hs-bc-grp hs-bc-grp--ann">
              <h3 className="hs-bc-gh">お知らせ</h3>
              <div className="hs-bc-pads">
                {ANNS.map((a, i) => (
                  <button
                    key={a.id}
                    type="button"
                    className="hs-bc-pad"
                    style={{ "--c": DYES[i % DYES.length] } as CSSProperties}
                    data-on={lit?.pad === a.id ? "" : undefined}
                    onClick={() => pressAnn(a, i)}
                  >
                    <Label parts={a.name} />
                  </button>
                ))}
              </div>
            </div>

            <div className="hs-bc-grp hs-bc-grp--bgm">
              <h3 className="hs-bc-gh">BGM</h3>
              <p className="hs-bc-gs">
                <span className="keep">{`流すのは 1 つずつ。`}</span>
                <span className="keep">{`3 分で止まります。`}</span>
              </p>
              <div className="hs-bc-pads">
                {SONGS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="hs-bc-pad hs-bc-pad--bgm"
                    style={{ "--c": s.c } as CSSProperties}
                    aria-pressed={bgm === s.id}
                    onClick={() => toggleBgm(s)}
                  >
                    <span className="hs-bc-ic" aria-hidden="true">
                      {bgm === s.id ? "■" : "▶"}
                    </span>
                    <span className="hs-bc-pad-t">{s.name}</span>
                  </button>
                ))}
              </div>
              <div className="hs-bc-vol">
                <label htmlFor="hs-bc-vol">BGM の音の大きさ</label>
                <span className="hs-bc-vol-in">
                  <span aria-hidden="true">小</span>
                  <input id="hs-bc-vol" type="range" min={0} max={100} step={5} value={vol} onChange={(e) => changeVol(Number(e.target.value))} />
                  <span aria-hidden="true">大</span>
                </span>
              </div>
            </div>

            <div className="hs-bc-grp hs-bc-grp--sfx">
              <h3 className="hs-bc-gh">こうかおん</h3>
              <div className="hs-bc-pads">
                {SFX.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="hs-bc-pad"
                    style={{ "--c": s.c } as CSSProperties}
                    data-on={lit?.pad === s.id ? "" : undefined}
                    onClick={() => pressSfx(s)}
                  >
                    <Label parts={s.name} />
                    <span className="hs-bc-pad-s">{s.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <p className="sr-only" aria-live="polite">
          {said.text}
          {said.n % 2 ? " " : ""}
        </p>
      </div>
    </section>
  );
}
