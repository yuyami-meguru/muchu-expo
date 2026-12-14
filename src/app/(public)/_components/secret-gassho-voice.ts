/*
 * しろの がっしょうだんの こえ（Web Audio で 作る 子どもの 合唱）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * 音の 通り道は secret-sound.ts の makeBus()（ページで 1 つの AudioContext・まとめの 音量・コンプレッサー・こだま）。ここでは 作らない。
 *
 * 1 人の こえ：のどの 音に にた 波（倍音が だんだん 小さく なる。のこぎり波より やわらか）を 2 つ、少し ずらして かさねる（合唱の ゆらぎ）
 *   - 出だし：0.09 秒で ふくらむ・高さは 少し 下から すくい上げる。ふるえ（5〜6 Hz）は 0.22 秒後から 0.5 秒かけて ふえる
 *   - おわり：0.1 秒ほどで そっと 消える（おして いる 間は のびる）
 * みんなの こえ：足してから 1 組の「声の 色」の フィルター（F1・F2・F3 の 山と、低い 音の 体）に 通す（足してから 通しても 同じ なので 軽い）。
 *   あ・い・う・え・お で 山の 高さが なめらかに かわる。上と 下の いらない 音は けずる（スマホの スピーカーでも 耳に いたく ならない）
 * 大きさ：母音と 高さで かわる 大きさは CAL で そろえる（A 特性で はかった 値）。同時に 歌う 数 n で 1 人ぶんを 1/n^0.4 に
 *   （曲は 1 つずつ・自由に おす ときは まとめの 音量で）。のこりは ページの コンプレッサー
 * 確かめ（2026-12-14）：手元の 画面で OfflineAudioContext に 8 つの 場面（1 人・8 人・和音・母音・曲・りんしょう 4 ぶ・はくしゅ）を 作り、
 *   ページと 同じ まとめを 通して いちばん 大きい 所 -13 dBFS・0.999 を こえる サンプル 0（道具は 手元の .work/agent-gassho/render-test.js）
 */

export type Vowel = "a" | "i" | "u" | "e" | "o";
export const VOWELS: readonly Vowel[] = ["a", "i", "u", "e", "o"];

/** 母音の 山（F1・F2・F3 の 周波数 Hz・強さ・Q） */
const FORMANT: Record<Vowel, readonly (readonly [hz: number, amp: number, q: number])[]> = {
  a: [[950, 1, 4], [1500, 0.62, 6], [3000, 0.2, 8]],
  i: [[330, 0.5, 3.5], [2800, 0.5, 8], [3500, 0.22, 9]],
  u: [[380, 0.55, 3.5], [1650, 0.5, 6], [2900, 0.16, 8]],
  e: [[560, 1, 4], [2250, 0.5, 7], [3100, 0.18, 8]],
  o: [[540, 1, 4], [900, 0.68, 5], [2900, 0.12, 8]],
};
/**
 * 母音と 高さで かわる 大きさの そろえ（dB。ド〜高い ド）。声の 山に 倍音が 重なると 大きく なるので、
 * 1 人ずつ OfflineAudioContext で 鳴らして A 特性の 大きさを はかり、61 dB（オルゴールの 音より 少し 下）に そろえた（2026-12-14）
 */
const CAL: Record<Vowel, readonly number[]> = {
  a: [5.3, 4.3, 3.4, 3.9, 3.3, 1.2, -0.7, 0.2],
  i: [5.0, 3.5, 0.5, -0.2, 0.3, 1.3, 1.8, 1.9],
  u: [5.3, 5.1, 2.7, 0.7, -2.1, -0.9, 0.4, 0.6],
  e: [1.8, 0.2, 1.7, 2.3, 2.4, 1.2, -2.3, -4.6],
  o: [0.6, 0.4, 1.8, 2.4, 2.1, -1.4, -4.8, -6.4],
};
const CAL_MIDI = [60, 62, 64, 65, 67, 69, 71, 72];
const calOf = (v: Vowel, midi: number) => 10 ** ((CAL[v][CAL_MIDI.indexOf(midi)] ?? 0) / 20);
/** 1 人の いちばん 大きい 所・まとめの 音量・出だし（秒）・消える はやさ（秒）・ふるえ（セント） */
const PEAK = 0.3;
const LEVEL = 0.9;
const ATT = 0.09;
const REL = 0.1;
const VIB = 18;
/** n 人で 歌う ときの 1 人ぶんの 大きさ */
const share = (n: number) => 1 / Math.max(1, n) ** 0.4;

const rand = () => Math.random();
const waves = new WeakMap<BaseAudioContext, PeriodicWave>();
/** のどの 音に にた 波（倍音の 強さ 1/n^1.3） */
function waveOf(ctx: BaseAudioContext) {
  let w = waves.get(ctx);
  if (!w) {
    const N = 40;
    const re = new Float32Array(N + 1);
    const im = new Float32Array(N + 1);
    for (let n = 1; n <= N; n++) im[n] = n ** -1.3;
    w = ctx.createPeriodicWave(re, im);
    waves.set(ctx, w);
  }
  return w;
}
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseOf(ctx: BaseAudioContext) {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.3), ctx.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = rand() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

type Voice = { oscs: OscillatorNode[]; lfo: OscillatorNode; env: GainNode; cal: GainNode; midi: number; on: number; off: number };
export type SingOpts = { v?: number; dur?: number; pan?: number; poly?: number };
export type Choir = ReturnType<typeof createChoir>;

/** 合唱団（ctx の 中で out へ 鳴らす。ページでは makeBus() の 通り道、確かめでは OfflineAudioContext） */
export function createChoir(ctx: BaseAudioContext, out: AudioNode, vowel0: Vowel) {
  const voices = new Map<string, Voice>();
  let vowel = vowel0;
  const mix = ctx.createGain();
  const sum = ctx.createGain();
  // 声の 色：3 つの 山（ならべて 通す）と、低い 音の 体
  const bands = [0, 1, 2].map(() => {
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    const g = ctx.createGain();
    mix.connect(f);
    f.connect(g);
    g.connect(sum);
    return { f, g };
  });
  const body = ctx.createBiquadFilter();
  body.type = "lowpass";
  body.frequency.value = 700;
  body.Q.value = 0.5;
  const bodyG = ctx.createGain();
  bodyG.gain.value = 0.26;
  mix.connect(body);
  body.connect(bodyG);
  bodyG.connect(sum);
  // 上（3.6 kHz より 上）と 下（150 Hz より 下）を けずる
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 3600;
  lp.Q.value = 0.6;
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 150;
  hp.Q.value = 0.6;
  const outG = ctx.createGain();
  sum.connect(lp);
  lp.connect(hp);
  hp.connect(outG);
  outG.connect(out);
  // はくしゅ・かけ声の 拍（声の 色を 通さない）
  const fx = ctx.createGain();
  fx.connect(out);

  function setVowel(v: Vowel, at = ctx.currentTime, tau = 0.045) {
    vowel = v;
    bands.forEach(({ f, g }, i) => {
      const [h, a, q] = FORMANT[v][i];
      f.frequency.setTargetAtTime(h, at, tau);
      f.Q.setTargetAtTime(q, at, tau);
      g.gain.setTargetAtTime(a, at, tau);
    });
    for (const x of voices.values()) x.cal.gain.setTargetAtTime(calOf(v, x.midi), at, tau);
  }
  // はじめは すぐ その 母音に
  bands.forEach(({ f, g }, i) => {
    [f.frequency.value, g.gain.value, f.Q.value] = FORMANT[vowel0][i];
  });
  outG.gain.value = LEVEL;

  const end = (v: Voice, t: number) => {
    const stop = t + REL * 6;
    for (const o of v.oscs) o.stop(stop);
    v.lfo.stop(stop);
  };

  /** id の こえを at で おわらせる（のばして いた こえ） */
  function release(id: string, at = ctx.currentTime) {
    const v = voices.get(id);
    if (!v || v.off !== Infinity) return;
    const t = Math.max(at, ctx.currentTime, v.on + 0.06);
    const g = v.env.gain;
    if (typeof g.cancelAndHoldAtTime === "function") g.cancelAndHoldAtTime(t);
    else {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
    }
    g.setTargetAtTime(0, t, REL);
    v.off = t;
    end(v, t);
  }

  return {
    ctx,
    release,
    /** id の こえで midi の 高さを at から 歌う（dur が あれば その 秒で おわる。なければ release まで のびる） */
    sing(id: string, midi: number, at: number, o: SingOpts = {}) {
      if (voices.has(id)) release(id, at);
      const t = Math.max(at, ctx.currentTime);
      const f = hz(midi);
      const peak = PEAK * (o.v ?? 1) * share(o.poly ?? 1);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(peak, t + ATT);
      env.gain.setTargetAtTime(peak * 0.86, t + ATT, 0.3);
      // ふるえ（ゆっくり ふえる）
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.2 + rand() * 0.7;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.setValueAtTime(0, t + 0.22);
      depth.gain.linearRampToValueAtTime(VIB, t + 0.72);
      lfo.connect(depth);
      const oscs = [
        [-6, 1],
        [7, 0.8],
      ].map(([cents, amp]) => {
        const osc = ctx.createOscillator();
        osc.setPeriodicWave(waveOf(ctx));
        // 少し 下から すくい上げる
        osc.frequency.setValueAtTime(f * 2 ** (-35 / 1200), t);
        osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
        osc.detune.value = cents;
        depth.connect(osc.detune);
        const g = ctx.createGain();
        g.gain.value = amp;
        osc.connect(g);
        g.connect(env);
        osc.start(t);
        return osc;
      });
      lfo.start(t);
      // 母音と 高さの そろえ（母音を かえたら ついて いく）
      const cal = ctx.createGain();
      cal.gain.value = calOf(vowel, midi);
      env.connect(cal);
      let tail: AudioNode = cal;
      if (o.pan && typeof ctx.createStereoPanner === "function") {
        const p = ctx.createStereoPanner();
        p.pan.value = o.pan;
        cal.connect(p);
        tail = p;
      }
      tail.connect(mix);
      const v: Voice = { oscs, lfo, env, cal, midi, on: t, off: Infinity };
      voices.set(id, v);
      oscs[0].onended = () => {
        tail.disconnect();
        if (voices.get(id) === v) voices.delete(id);
      };
      if (o.dur !== undefined) {
        const off = t + Math.max(ATT + 0.03, o.dur);
        env.gain.setTargetAtTime(0, off, REL);
        v.off = off;
        end(v, off);
      }
    },
    setVowel,
    /** 自由に おして いる こえの 数（まとめの 音量を そろえる） */
    free(n: number, at = ctx.currentTime) {
      mix.gain.setTargetAtTime(share(n), at, 0.05);
    },
    /** at に 歌って いる こえの 数 */
    count(at = ctx.currentTime) {
      let n = 0;
      for (const v of voices.values()) if (v.on <= at && at < v.off + REL * 3) n++;
      return n;
    },
    /** かけ声の 拍（コン） */
    tick(at: number, hi = false) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hi ? 1568 : 1175;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.13, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, at + 0.09);
      o.connect(g);
      g.connect(fx);
      o.start(at);
      o.stop(at + 0.12);
    },
    /** はくしゅ（パチパチ。だんだん ふえて、へっていく） */
    clap(at: number, secs = 1.8) {
      const buf = noiseOf(ctx);
      const n = 34;
      for (let i = 0; i < n; i++) {
        const u = (i + rand()) / n;
        const t = at + secs * u ** 1.15;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = 0.85 + rand() * 0.35;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1000 + rand() * 1100;
        bp.Q.value = 1.3;
        const g = ctx.createGain();
        const a = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.15)) + 0.12;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(a * (0.6 + rand() * 0.4), t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
        src.connect(bp);
        bp.connect(g);
        g.connect(fx);
        src.start(t, rand() * 0.2, 0.09);
      }
    },
    /** いますぐ ぜんぶ 止める（消えるのは 0.1 秒ほどで） */
    kill() {
      const t = ctx.currentTime;
      for (const v of voices.values()) {
        const g = v.env.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.setTargetAtTime(0, t, 0.03);
        for (const o of v.oscs) o.stop(t + 0.25);
        v.lfo.stop(t + 0.25);
      }
      voices.clear();
    },
  };
}
