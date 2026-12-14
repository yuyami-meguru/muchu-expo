/*
 * しろの コップけんばんの 音（Web Audio で 作る）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * 音の 通り道は secret-sound.ts の makeBus()（ページで 1 つの AudioContext・まとめの 音量・コンプレッサー・こだま）。ここでは 作らない。
 * - ring：たたいた ガラスの コップ。いちばん下の 音（長く のこる）と、ほんの 少し ずらした 音（ふたつが まざって ゆらゆら＝うなり）、
 *   整数倍で ない 上の 音（2.71 倍・5.17 倍。すぐ 消える）、たたいた「コツ」（みじかい 雑音）。高い 音ほど 少し 小さく
 * - pour：水を そそぐ「シャー」（雑音。水が ふえるほど 高く なる＝びんに 水を 入れる ときと 同じ）・blip：あわの「ポコ」
 * - gulp：しろが のむ「ごくっ」・tick：しろが ばちで かぞえる「コン」・funny：ひみつの ちいさな コップの へんな 音
 * 同時に 鳴る コップは LIMIT まで（こえたら いちばん 古い 音を すぐ 消す）
 */

const rand = () => Math.random();
const LIMIT = 16;
const voices: { out: GainNode; end: number }[] = [];
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseOf(ctx: BaseAudioContext) {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = rand() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

/** 1 つの サインの 音（すぐ 立ち上がって、dur 秒で 消える） */
function part(ctx: BaseAudioContext, to: AudioNode, f: number, at: number, peak: number, dur: number, type: OscillatorType = "sine") {
  if (f > 16000) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(to);
  o.start(at);
  o.stop(at + dur + 0.03);
}

/** みじかい 雑音（hz の まわりだけ 通す） */
function noise(ctx: BaseAudioContext, to: AudioNode, at: number, peak: number, dur: number, hz: number, q = 1.2) {
  const s = ctx.createBufferSource();
  s.buffer = noiseOf(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = hz;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(bp).connect(g).connect(to);
  s.start(at, rand() * 0.5);
  s.stop(at + dur + 0.02);
}

/** コップを たたいた 音（f：いちばん下の 音の Hz・at：鳴らす 時刻・v：強さ・pan：左右 -1〜1） */
export function ring(to: AudioNode, f: number, at: number, v = 1, pan = 0) {
  const ctx = to.context;
  const now = ctx.currentTime;
  for (let k = voices.length - 1; k >= 0; k--) if (voices[k].end < now) voices.splice(k, 1);
  while (voices.length >= LIMIT) {
    const old = voices.shift();
    old?.out.gain.setTargetAtTime(0, now, 0.02);
  }
  const t = Math.max(now, at);
  const out = ctx.createGain();
  out.gain.value = v * Math.min(1.15, (620 / f) ** 0.35);
  if (pan && "createStereoPanner" in ctx) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(p).connect(to);
  } else out.connect(to);
  part(ctx, out, f, t, 0.3, 2.8);
  part(ctx, out, f * 1.0023, t, 0.13, 2.3);
  part(ctx, out, f * 2.71, t, 0.075, 0.7);
  part(ctx, out, f * 5.17, t, 0.03, 0.22);
  noise(ctx, out, t, 0.07, 0.03, 3400);
  voices.push({ out, end: t + 2.85 });
}

/** 水を そそぐ「シャー」（set(h) で 高さを かえる・stop で 止める） */
export function pour(to: AudioNode, h: number) {
  const ctx = to.context;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = noiseOf(ctx);
  s.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.8;
  bp.frequency.value = 700 + 3000 * h * h;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.06, t + 0.1);
  s.connect(bp).connect(g).connect(to);
  s.start(t);
  return {
    set(x: number) {
      bp.frequency.setTargetAtTime(700 + 3000 * x * x, ctx.currentTime, 0.05);
    },
    stop() {
      const u = ctx.currentTime;
      g.gain.cancelScheduledValues(u);
      g.gain.setValueAtTime(g.gain.value, u);
      g.gain.linearRampToValueAtTime(0, u + 0.12);
      s.stop(u + 0.2);
    },
  };
}

/** あわの「ポコ」（水が ふえるほど 高い） */
export function blip(to: AudioNode, h: number) {
  const ctx = to.context;
  const t = ctx.currentTime;
  const f = (520 + 2600 * h * h) * (0.85 + rand() * 0.3);
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(f * 1.35, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.06, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + 0.09);
}

/** しろが のむ「ごくっ」 */
export function gulp(to: AudioNode) {
  const ctx = to.context;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(300, t);
  o.frequency.exponentialRampToValueAtTime(120, t + 0.11);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.22, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + 0.18);
  noise(ctx, to, t, 0.05, 0.06, 500, 0.8);
}

/** しろが ばちで かぞえる「コン」 */
export function tick(to: AudioNode, at: number, accent = false) {
  const ctx = to.context;
  part(ctx, to, accent ? 1760 : 1320, Math.max(ctx.currentTime, at), 0.14, 0.07, "triangle");
}

/** ひみつの ちいさな コップ（0：ピョーン・1：ぽよよん・2：チリリン） */
export function funny(to: AudioNode, kind: number) {
  const ctx = to.context;
  const t = ctx.currentTime;
  if (kind === 2) {
    ring(to, 2794, t, 0.7, 0.6);
    ring(to, 3136, t + 0.08, 0.6, 0.7);
    ring(to, 3520, t + 0.16, 0.5, 0.8);
    return;
  }
  const o = ctx.createOscillator();
  o.type = kind ? "triangle" : "sine";
  const f = o.frequency;
  if (kind === 0) {
    f.setValueAtTime(1400, t);
    f.exponentialRampToValueAtTime(3300, t + 0.2);
    f.exponentialRampToValueAtTime(2800, t + 0.5);
  } else {
    f.setValueAtTime(2600, t);
    f.exponentialRampToValueAtTime(1100, t + 0.35);
    f.exponentialRampToValueAtTime(1500, t + 0.55);
  }
  // ふるえ（ビブラート）
  const lfo = ctx.createOscillator();
  lfo.frequency.value = kind ? 9 : 15;
  const depth = ctx.createGain();
  depth.gain.value = kind ? 130 : 60;
  lfo.connect(depth).connect(o.detune);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(kind ? 0.12 : 0.14, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
  o.connect(g).connect(to);
  o.start(t);
  lfo.start(t);
  o.stop(t + 0.65);
  lfo.stop(t + 0.65);
}
