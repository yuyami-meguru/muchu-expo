/*
 * ひみつのホームの音（演出・白いバンダナの楽器・小物）。音のファイルは使わず、ブラウザの中で音を作る（Web Audio）。
 * 2026-11-30 ユーザー「限界まで面白さやギミックの追加を」→「白紙のページに、新しい物語が奏でられる。」の「奏でる」を音にした。
 * - 「音を出す」にした人だけ鳴らす（はじめは鳴らさない）。ブラウザの決まりで、押した（触った）ときにしか鳴らし始められない
 *   → ボタンを押したときに unlockAudio() を呼ぶ
 * - 8 色＝ドレミファソラシド（赤＝ド … ピンク＝高いド）
 */
import type { Note, NoteKind } from "./opening/types";

type AudioCtor = typeof AudioContext;

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let echoIn: GainNode | null = null;
/** 演出でない音（バンダナ・小物）の通り道（そのままの音と、こだまの両方へ） */
let direct: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

const C5 = 523.25;
const freq = (n: number) => C5 * 2 ** (n / 12);

/** 押したときに呼ぶ。音を出せる用意をする（できなければ false） */
export function unlockAudio(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (!ac) {
      const AC: AudioCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!AC) return false;
      ac = new AC();
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      master = ac.createGain();
      master.gain.value = 0.42;
      master.connect(comp);
      comp.connect(ac.destination);
      // 小さなこだま（オルゴールの箱の中で鳴っているような広がり）
      echoIn = ac.createGain();
      echoIn.gain.value = 0.22;
      const delay = ac.createDelay(1);
      delay.delayTime.value = 0.19;
      const fb = ac.createGain();
      fb.gain.value = 0.32;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2600;
      echoIn.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(master);
      direct = ac.createGain();
      direct.connect(master);
      direct.connect(echoIn);
      // 風の音に使う雑音（1 秒ぶん）
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    // 止まっている（suspended）ときと、iPhone でほかのアプリから戻ったとき（interrupted）は、また動かす
    if (ac.state !== "running" && ac.state !== "closed") void ac.resume();
    // iPhone：押したときに無音を 1 回鳴らすと、そのあと鳴らせるようになる
    const s = ac.createBufferSource();
    s.buffer = ac.createBuffer(1, 1, 22050);
    s.connect(ac.destination);
    s.start(0);
    return true;
  } catch {
    return false;
  }
}

/** 音を鳴らせる状態か（unlockAudio のあと） */
export const audioReady = () => !!ac && ac.state === "running";

/** 1 回の演出ぶんの音の通り道。stop() でまとめて止める（とちゅうで飛ばしたとき） */
export type Bus = { node: GainNode; stop(): void };
export function makeBus(): Bus | null {
  if (!ac || !master) return null;
  const node = ac.createGain();
  node.gain.value = 1;
  node.connect(master);
  if (echoIn) node.connect(echoIn);
  return {
    node,
    stop() {
      if (!ac) return;
      const now = ac.currentTime;
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(node.gain.value, now);
      node.gain.linearRampToValueAtTime(0, now + 0.15);
      setTimeout(() => node.disconnect(), 400);
    },
  };
}

function env(g: GainNode, at: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

function tone(to: AudioNode, type: OscillatorType, f: number, at: number, peak: number, attack: number, decay: number, detune = 0) {
  if (!ac) return;
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (detune) o.detune.setValueAtTime(detune, at);
  const g = ac.createGain();
  env(g, at, peak, attack, decay);
  o.connect(g);
  g.connect(to);
  o.start(at);
  o.stop(at + attack + decay + 0.05);
}

/** 1 つの音を鳴らす（at は AudioContext の時刻。なければ今すぐ。delay 秒だけ遅らせることもできる） */
export function playNote(note: Pick<Note, "n" | "v" | "kind">, at?: number, bus?: Bus | null, delay = 0) {
  if (!ac || !master) return;
  const to: AudioNode | null = bus?.node ?? direct;
  if (!to) return;
  const t = Math.max(ac.currentTime, at ?? ac.currentTime) + 0.005 + delay;
  const v = Math.min(1, Math.max(0.05, note.v ?? 0.5));
  playInto(to, note.kind ?? "box", freq(note.n ?? 0), t, v);
}

function playInto(to: AudioNode, kind: NoteKind, f: number, t: number, v: number) {
  if (!ac) return;
  switch (kind) {
    case "box": // オルゴール：澄んだ音に、すぐ消える高い倍音
      tone(to, "sine", f, t, 0.36 * v, 0.004, 1.5);
      tone(to, "sine", f * 3.01, t, 0.07 * v, 0.002, 0.42);
      tone(to, "sine", f * 5.43, t, 0.03 * v, 0.002, 0.16);
      break;
    case "bell": // 鐘：長く残る
      tone(to, "sine", f, t, 0.3 * v, 0.006, 2.6);
      tone(to, "sine", f * 2.76, t, 0.09 * v, 0.004, 1.2);
      tone(to, "sine", f * 5.4, t, 0.04 * v, 0.003, 0.5);
      break;
    case "chip": // ピコピコ（ドットの演出）
      tone(to, "square", f, t, 0.07 * v, 0.002, 0.16);
      tone(to, "square", f * 2, t + 0.05, 0.035 * v, 0.002, 0.1);
      break;
    case "pluck": // 弦（ギター）
      tone(to, "triangle", f / 2, t, 0.3 * v, 0.003, 0.9);
      tone(to, "sine", f, t, 0.12 * v, 0.002, 0.5);
      break;
    case "pop": {
      // 泡がはじける：高い所から下がる短い音
      const o = ac.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * 2.2, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.9, t + 0.07);
      const g = ac.createGain();
      env(g, t, 0.28 * v, 0.002, 0.13);
      o.connect(g);
      g.connect(to);
      o.start(t);
      o.stop(t + 0.2);
      break;
    }
    case "swish": {
      // 風の音：雑音を、高さを動かしながら通す
      if (!noiseBuf) return;
      const s = ac.createBufferSource();
      s.buffer = noiseBuf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(500, t);
      bp.frequency.exponentialRampToValueAtTime(3800, t + 0.5);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
      s.connect(bp);
      bp.connect(g);
      g.connect(to);
      s.start(t);
      s.stop(t + 0.7);
      break;
    }
  }
}

/** 演出の音を、まとめて予約する（t はミリ秒。いまからの時刻。speed は演出のはやさ）。多すぎる音は間引く */
export function scheduleNotes(notes: readonly Note[] | undefined, bus: Bus | null, fromMs = 0, speed = 1) {
  if (!ac || !notes?.length) return;
  const base = ac.currentTime + 0.03;
  let lastT = -1;
  let inWin = 0;
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    if (n.t < fromMs) continue;
    // 40 ミリ秒の間に 3 つより多くは鳴らさない（耳が痛くならないように）
    if (n.t - lastT < 40) {
      if (++inWin > 3) continue;
    } else {
      inWin = 0;
      lastT = n.t;
    }
    playNote(n, base + (n.t - fromMs) / speed / 1000, bus);
  }
}
