/*
 * じょやの かねの 音（Web Audio で 作る）。v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）
 * 通り道は secret-sound.ts の makeBus()（ページで 1 つの AudioContext・まとめの 音量・コンプレッサー・こだま）。ここでは 作らない。
 * - gong：木が あたる「ドッ」→ いちばん下の 音（131 Hz ぐらい・8 秒のこる）と、整数倍で ない 上の 音。どれも ほんの 少し ずらした 2 本で 鳴らすので、
 *   大きく なったり 小さく なったり する（ウォン ウォン＝うなり）。スマホの 小さな スピーカーは 低い 音が 出ないので、390〜900 Hz も 長めに のこす。あかりの 音（ド〜高いド）を そっと まぜる
 * - kon：弱い「コン…」・poko：しりもちと 木の「ぽこっ」・creak：つなの「ギッ」・now：「いま！」の 小さな 合図・hoot：ふくろうの「ホーッ」・puff：もやもや・雪の「ぽふっ」
 * 同時に 鳴る かねは LIMIT まで（こえたら いちばん 古い かねを しずかに けす）
 */

const rand = () => Math.random();
const LIMIT = 3;
const C5 = 523.25;
/** かねの 音の もと：[高さ Hz, 強さ, のこる 秒, うなり Hz, 立ち上がり 秒] */
const PARTS: readonly (readonly [number, number, number, number, number])[] = [
  [130.8, 0.3, 8, 0.9, 0.03], [217, 0.13, 5, 1.3, 0.014], [264, 0.15, 4.6, 1.2, 0.01], [396, 0.17, 4.6, 1.05, 0.006], [468, 0.1, 3.4, 0, 0.005], [529, 0.09, 3, 1.6, 0.005],
  [642, 0.075, 2.2, 0, 0.004], [702, 0.06, 1.7, 1.9, 0.004], [884, 0.05, 1.1, 0, 0.003], [957, 0.035, 0.8, 0, 0.003], [1212, 0.026, 0.45, 0, 0.003], [1705, 0.016, 0.22, 0, 0.002],
];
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
type Tone = { type?: OscillatorType; to?: number; rise?: number; keep?: number };
/** 1 つの 音（f から to へ すべる・rise 秒で 立ち上がり、dur 秒で 消える。keep：dur 秒 あとに のこる わりあい。大きいほど よいんが ながい） */
function tone(ctx: BaseAudioContext, out: AudioNode, f: number, at: number, peak: number, dur: number, { type = "sine", to = f, rise = 0.004, keep = 0.001 }: Tone = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + rise);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * keep), at + rise + dur);
  g.gain.linearRampToValueAtTime(0, at + rise + dur + 0.12);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + rise + dur + 0.14);
}
/** 雑音（hz の まわりだけ。to へ すべる） */
function hush(ctx: BaseAudioContext, out: AudioNode, at: number, peak: number, dur: number, hz: number, q = 0.9, to = hz, rise = 0.003) {
  const s = ctx.createBufferSource();
  s.buffer = noiseOf(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = q;
  bp.frequency.setValueAtTime(hz, at);
  if (to !== hz) bp.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, at + rise + dur);
  s.connect(bp).connect(g).connect(out);
  s.start(at, rand() * 0.4);
  s.stop(at + rise + dur + 0.03);
}

export function createVoice(to: AudioNode) {
  const ctx = to.context;
  const alive: { out: GainNode; end: number }[] = [];
  const t0 = () => ctx.currentTime + 0.004;
  /** かね 1 回ぶんの 入れもの（多すぎたら 古い ものを しずかに） */
  function slot(v: number, len: number) {
    const now = ctx.currentTime;
    for (let k = alive.length - 1; k >= 0; k--) if (alive[k].end < now) alive.splice(k, 1);
    while (alive.length >= LIMIT) alive.shift()?.out.gain.setTargetAtTime(0, now, 0.12);
    // 前の かねは すこし しずかに（かさなって 大きく なりすぎない）
    for (const a of alive) a.out.gain.setTargetAtTime(a.out.gain.value * 0.62, now, 0.1);
    const out = ctx.createGain();
    out.gain.value = v;
    out.connect(to);
    alive.push({ out, end: now + len });
    return out;
  }
  return {
    /** ゴーーン（n は まぜる 音の 高さ。ド＝0。なければ かねだけ） */
    gong(v = 1, n: number | null = null) {
      const t = t0();
      const out = slot(v, 8.2);
      for (const [f, p, d, beat, rise] of PARTS) {
        const how = { rise, keep: 0.014 };
        tone(ctx, out, f - beat / 2, t, p * (beat ? 0.62 : 1), d, how);
        if (beat) tone(ctx, out, f + beat / 2, t, p * 0.45, d * 0.96, how);
      }
      tone(ctx, out, 168, t, 0.42, 0.13, { to: 58, rise: 0.002 });
      tone(ctx, out, 540, t, 0.09, 0.04, { type: "triangle", to: 330, rise: 0.001 });
      hush(ctx, out, t, 0.5, 0.07, 260, 0.7);
      hush(ctx, out, t, 0.08, 0.02, 1900, 0.8);
      if (n === null) return;
      const f = C5 * 2 ** (n / 12);
      tone(ctx, out, f, t + 0.05, 0.085, 2.6, { rise: 0.02 });
      tone(ctx, out, f * 2.003, t + 0.05, 0.022, 1.3, { rise: 0.012 });
    },
    /** コン…（弱い） */
    kon(v = 1) {
      const t = t0();
      const out = slot(v * 1.35, 1.4);
      for (const [f, p, d] of [[264, 0.1, 1.1], [396, 0.15, 1], [642, 0.1, 0.6], [884, 0.07, 0.35], [1212, 0.04, 0.16]] as const) tone(ctx, out, f, t, p, d);
      tone(ctx, out, 200, t, 0.14, 0.07, { to: 110, rise: 0.002 });
      hush(ctx, out, t, 0.1, 0.03, 900);
    },
    /** すべる「ずるっ」 */
    slide() {
      hush(ctx, to, t0(), 0.16, 0.26, 1500, 1.4, 480, 0.03);
      tone(ctx, to, 620, t0(), 0.06, 0.24, { type: "triangle", to: 210, rise: 0.02 });
    },
    /** 木が そっと あたる「ぽこっ」 */
    poko() {
      const t = t0();
      tone(ctx, to, 470, t, 0.2, 0.07, { to: 330, rise: 0.002 });
      tone(ctx, to, 350, t + 0.1, 0.24, 0.11, { to: 235, rise: 0.002 });
      tone(ctx, to, 940, t + 0.1, 0.05, 0.05, { type: "triangle", rise: 0.001 });
    },
    /** 雪・もやもやの「ぽふっ」 */
    puff(v = 1) {
      hush(ctx, to, t0(), 0.3 * v, 0.16, 420, 0.6, 210, 0.012);
    },
    /** つなの「ギッ」（k：0〜1 の ひきぐあい） */
    creak(k: number) {
      const t = t0();
      for (let i = 0; i < 3; i++) hush(ctx, to, t + i * 0.024, 0.05 + 0.04 * k, 0.018, 620 + 420 * k + i * 60, 7);
    },
    /** 「いま！」 */
    now() {
      const t = t0();
      tone(ctx, to, 1568, t, 0.055, 0.16);
      tone(ctx, to, 2093, t + 0.075, 0.06, 0.3);
    },
    /** ふくろうの「ホーッ」 */
    hoot() {
      const t = t0() + 0.1;
      tone(ctx, to, 370, t, 0.1, 0.1, { to: 352, rise: 0.04 });
      tone(ctx, to, 388, t + 0.24, 0.13, 0.42, { to: 349, rise: 0.08 });
      hush(ctx, to, t + 0.24, 0.02, 0.4, 700, 1.2, 600, 0.08);
    },
  };
}
export type Voice = ReturnType<typeof createVoice>;
