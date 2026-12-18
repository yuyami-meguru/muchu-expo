/*
 * しろの でんしゃ うんてん（secret-unten.tsx）の うごき・線路・はんてい。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * 画面も React も 使わない（node からも 読める。.work/agent-v53-un/sim.mts が、子ども・大人・じどうの うんてんを たくさん 走らせて 確かめる）
 * - 長さは m、はやさは m/s。でんしゃの 場所 x は「ドアの しるし」の 場所（先頭は その NOSE 先・うしろは TAIL 後ろ）
 * - レバー（n）：マイナスが ブレーキ・0 が なし・プラスが すすむ。うごかしてから DEAD 秒は なにも おきず、そのあと TAU 秒で じわっと きく（本物の でんしゃの おくれ）。
 *   なしの ときは、ころがり（すこしずつ おそくなる）。坂では、のぼりで おそく・くだりで はやく なる
 * - かんたん（5 だん）だけ「おたすけ ブレーキ」：ブレーキを 入れた ときに、いまの だんの ままで どこに とまるかを 計算して、ずれが 4 分の 1 くらいに なる ところを めざす
 *   （ブレーキの つよさを 0.6〜1.45 倍の あいだで かげんする。入れなおすと めざす ところも 変わる）。くわしい（9 だん）は おたすけ なし
 * - ぴったり ±50 cm・じょうず ±200 cm。どれだけ いきすぎても だいじょうぶ：このままでは OVER より 行きすぎる ときは じどうで ブレーキ
 * - いちばん 下に、でんしゃの 音（createVoice）。通り道は secret-sound.ts の makeBus()（ここでは AudioContext を 作らない）
 */

export type Mode = "easy" | "fine";
/** b：ブレーキの つよさ（m/s²。1 だん目から）・p：すすむ ちからと、そこまで 出る はやさ（1 だん目から） */
export type Spec = { min: number; max: number; b: readonly number[]; p: readonly (readonly [number, number])[]; assist: boolean };
export const SPEC: Record<Mode, Spec> = {
  easy: { min: -2, max: 2, b: [1.5, 3], p: [[1.15, 7.4], [2.1, 14.1]], assist: true },
  fine: { min: -5, max: 3, b: [0.5, 1, 1.5, 2.1, 2.8], p: [[1, 6.2], [1.6, 10.8], [2.2, 15.3]], assist: false },
};
/** ひじょう ブレーキ・じどう ブレーキの つよさ */
export const EB = 3.8;
export const KMH = 3.6;
/** 1 m が 絵の なん ドットか */
export const PPM = 8;
/** ドアの しるしから 先頭・うしろの はしまで（m） */
export const NOSE = 2.9;
export const TAIL = 13.4;

/* ───── 線路 ───── */

/** 停止線（しろの えき・ゆき・うみ・ほし・はな） */
export const LINES = [0, 160, 340, 520, 690] as const;
export const LEGS = LINES.length - 1;
/** とくべつな 場所（m）：ふみきり・トンネル・鉄橋・はやさの きまり（40）・すれちがい */
export const CROSS = 72;
export const TUNNEL = [196, 236] as const;
export const BRIDGE = [262, 292] as const;
export const LIMITS = [{ from: 254, to: 296, kmh: 40 }] as const;
export const MEET = 436;
const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
/** 線路の 高さ（ドット。ほしの えきは 丘の 上） */
const HILL = 16;
export const rise = (x: number) => HILL * (smooth((x - 364) / 66) - smooth((x - 540) / 66));
/** 坂（m あたり なん m のぼるか） */
const slope = (x: number) => (rise(x + 0.5) - rise(x - 0.5)) / PPM;
/** その 場所の はやさの きまり（km/h。なければ 0） */
export const limitAt = (x: number) => LIMITS.find((l) => x >= l.from && x <= l.to)?.kmh ?? 0;

/* ───── でんしゃ ───── */

/** want：レバーの だん・n：いま きいている だん・wait：きくまでの のこり秒・f：レバーが 生む ちから・a：いまの 加速・aim：おたすけが めざす 場所・eb：ひじょう／じどう ブレーキ */
export type Train = { x: number; v: number; a: number; f: number; want: number; n: number; wait: number; aim: number | null; eb: boolean };
export const newTrain = (x = 0): Train => ({ x, v: 0, a: 0, f: 0, want: 0, n: 0, wait: 0, aim: null, eb: false });

export const DT = 1 / 120;
const DEAD = { brake: 0.14, other: 0.08 };
const TAU = { brake: 0.3, off: 0.22, power: 0.34 };
const G = 9.8;
/** ころがりの ていこう。とまりかけは すこし 大きく（だらだら うごきつづけない） */
const drag = (v: number) => 0.07 + 0.006 * v + (v < 1.2 ? 0.13 * (1 - v / 1.2) : 0);

/** レバーを n だんに（めざす だんを 覚える。きくのは すこし あと） */
export function setNotch(t: Train, n: number) {
  if (t.want === n) return false;
  t.want = n;
  t.wait = n < 0 ? DEAD.brake : DEAD.other;
  return true;
}

function forceOf(t: Train, sp: Spec) {
  if (t.eb) return -EB;
  if (t.n > 0) {
    const [a, top] = sp.p[t.n - 1];
    return a * Math.min(1, Math.max(0, (top - t.v) / 2.4));
  }
  if (t.n === 0) return 0;
  const b = sp.b[-t.n - 1];
  const left = t.aim === null ? 0 : t.aim - t.x;
  if (t.aim === null || left <= 0.02 || t.v < 0.25) return t.f < -0.1 && t.aim !== null ? t.f : -b;
  // おたすけ：のこりの 長さで ちょうど とまる つよさ（ていこうと 坂の 分は ひく）
  const need = (t.v * t.v) / (2 * left) - drag(t.v) - G * slope(t.x);
  return -Math.min(b * 1.45, Math.max(b * 0.6, need));
}

/** dt 秒 すすめる。とまった しゅんかんなら、その ときの ゆれ（m/s²）を 返す */
export function step(t: Train, sp: Spec, line: number, dt = DT, help = sp.assist) {
  if (t.want !== t.n && (t.wait -= dt) <= 0) {
    t.n = t.want;
    t.aim = null;
    if (help && t.n < 0 && t.v > 0.3) {
      const e = stopAt(t, sp) - line;
      if (e > -62 && e < 30) t.aim = line + 1.75 * Math.tanh((e * 0.25) / 1.75);
    }
  }
  const to = forceOf(t, sp);
  const tau = to < t.f ? (to < 0 ? TAU.brake : TAU.off) : to > 0 ? TAU.power : TAU.off;
  t.f += (to - t.f) * (1 - Math.exp(-dt / tau));
  if (t.v <= 0 && t.f <= drag(0) + G * slope(t.x)) {
    t.a = 0;
    return null;
  }
  t.a = t.f - drag(t.v) - G * slope(t.x);
  const v = t.v + t.a * dt;
  if (v <= 0) {
    const jolt = -t.a;
    t.x += (t.v * t.v) / (2 * Math.max(0.05, jolt));
    t.v = 0;
    t.a = 0;
    return jolt;
  }
  t.x += ((t.v + v) / 2) * dt;
  t.v = v;
  return null;
}

/** いまの だん（または n だん）の ままで、どこに とまるか（おたすけは 入れない） */
export function stopAt(t: Train, sp: Spec, n = t.n, dt = 1 / 60) {
  const c: Train = { ...t, aim: null };
  if (n !== c.n) setNotch(c, n);
  else c.want = n;
  for (let i = 0; i < 1800 && c.v > 0; i++) step(c, sp, 0, dt, false);
  return c.x;
}

/** いま きいている だんの ままで、どこに とまるか（おたすけも 入れて。とまる みこみの しるし） */
export function willStop(t: Train, sp: Spec, dt = 1 / 60) {
  const c: Train = { ...t };
  for (let i = 0; i < 1800 && c.v > 0; i++) step(c, sp, 0, dt, false);
  return c.x;
}

/** このままでは OVER m より 行きすぎる ときの、じどう ブレーキ（とまるのは 線の 4〜5 m 先＝「すこし ずれた」に なる） */
const OVER = 4.5;
export const tooFast = (t: Train, line: number) => !t.eb && t.v > 0.8 && (t.v * t.v) / (2 * (EB + 0.14)) + t.v * 0.27 > line - t.x + OVER;

/** 「ここから ブレーキ」の 場所（k だんで とまる 長さ＋おすまでの ゆとり react 秒） */
export function brakeFrom(t: Train, sp: Spec, line: number, k = -1, react = 0.4) {
  const c: Train = { ...t, want: 0, n: 0, wait: 0, aim: null, f: 0, x: line - 60 };
  return line - (stopAt(c, sp, k) - c.x) - t.v * react;
}

/* ───── はんてい ───── */

/** 2 ぴったり・1 じょうず・0 すこし ずれた */
export type Grade = 0 | 1 | 2;
export const gradeOf = (cm: number): Grade => (Math.abs(cm) <= 50 ? 2 : Math.abs(cm) <= 200 ? 1 : 0);
/** のりごこち：2 ふんわり・1 ふつう・0 ガクン（とまった しゅんかんの ゆれで） */
export const softOf = (jolt: number): Grade => (jolt <= 0.8 ? 2 : jolt <= 1.9 ? 1 : 0);
/** めんきょの くらい（4 えきの ずれの 合計 cm で）。0 が いちばん 上 */
export const RANK_CM = [60, 200, 800, 2000] as const;
export const rankOf = (total: number) => {
  const i = RANK_CM.findIndex((m) => total <= m);
  return i < 0 ? RANK_CM.length : i;
};

/* ───── じどうの うんてん（確かめる用） ───── */

/** その ときの いちばん よい だん。はやさの きまりも まもる */
export function pilot(t: Train, sp: Spec, line: number): number {
  const left = line - t.x;
  const lim = LIMITS.find((l) => t.x < l.to && t.x + t.v * 2.2 > l.from);
  const top = lim ? lim.kmh / KMH - 0.5 : 99;
  if (t.v < 0.05 && left > 0.4) return left > 12 ? sp.max : 1;
  // いまの だん・ほかの ブレーキの だんで、どこに とまるかを くらべる
  const soft = -1;
  const mid = sp.assist ? -1 : -3;
  if (t.want >= 0) {
    if (stopAt(t, sp, mid) >= line - 0.15) return mid;
    if (t.v > top + 0.3) return soft;
    return t.v < top - 0.2 ? sp.max : 0;
  }
  if (t.v > top && stopAt(t, sp, t.want) < line - 4) return t.want;
  if (sp.assist) return stopAt(t, sp, mid) < line - 9 && t.v < top ? 0 : mid;
  let best = t.want;
  let err = Math.abs(stopAt(t, sp, t.want) - line) - 0.12;
  for (let n = -1; n >= sp.min; n--) {
    const e = Math.abs(stopAt(t, sp, n) - line) + (n < -3 ? 0.4 : 0);
    if (e < err) {
      best = n;
      err = e;
    }
  }
  return best;
}

/* ───── 音 ───── */

/** でんしゃが 通る つぎめの 間（m）と、台車の 場所（ドアの しるしから m）。ガタン ゴトン */
export const JOINT = 12.5;
export const BOGIES = [1.4, -3.2, -7, -11.6] as const;
const DO = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseOf(ctx: BaseAudioContext) {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}
/** 走って いる あいだの 音：モーター（はやさの ドレミ。はちまきの 色と おなじ だん）・ゴーという 走る 音。to は makeBus() の node */
export function createVoice(to: AudioNode) {
  const ctx = to.context;
  const amp = (v: number) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const filter = (type: BiquadFilterType, hz: number, q: number) => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = hz;
    b.Q.value = q;
    return b;
  };
  const osc = (type: OscillatorType, hz: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    return o;
  };
  const [motor, roll, deep] = [amp(0), amp(0), amp(0)];
  const [o1, o2] = [osc("sawtooth", 130), osc("triangle", 260)];
  const lp = filter("lowpass", 900, 0.8);
  const half = amp(0.5);
  o1.connect(half).connect(lp);
  o2.connect(lp);
  lp.connect(motor).connect(to);
  const src = ctx.createBufferSource();
  src.buffer = noiseOf(ctx);
  src.loop = true;
  const [mid, low] = [filter("bandpass", 500, 0.6), filter("lowpass", 170, 0.7)];
  src.connect(mid).connect(roll).connect(to);
  src.connect(low).connect(deep).connect(to);
  for (const n of [o1, o2, src]) n.start();

  /** みじかい 雑音 */
  function hit(at: number, hz: number, q: number, peak: number, dur: number, rise = 0.002) {
    const n = ctx.createBufferSource();
    n.buffer = noiseOf(ctx);
    const g = amp(0);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, at + rise + dur);
    n.connect(filter("bandpass", hz, q)).connect(g).connect(to);
    n.start(at, Math.random());
    n.stop(at + rise + dur + 0.02);
  }
  /** 高さが うごく 音 */
  function tone(type: OscillatorType, f0: number, f1: number, at: number, peak: number, hold: number, end: number, attack = 0.004, cut = 0) {
    const o = osc(type, f0);
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + attack + hold + end);
    const g = amp(0);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + end);
    if (cut) o.connect(filter("lowpass", cut, 0.6)).connect(g);
    else o.connect(g);
    g.connect(to);
    o.start(at);
    o.stop(at + attack + hold + end + 0.03);
  }
  const t0 = () => ctx.currentTime + 0.003;
  return {
    /** 1 コマごと：v はやさ・f レバーの ちから・level 色の 数（0〜8） */
    drive(v: number, f: number, level: number, where: "" | "tunnel" | "bridge") {
      const t = ctx.currentTime;
      const hz = 146.8 * 2 ** (DO[Math.max(0, level - 1)] / 12);
      o1.frequency.setTargetAtTime(hz, t, 0.012);
      o2.frequency.setTargetAtTime(hz * 2, t, 0.012);
      const push = f > 0.1 ? Math.min(1, f / 1.1) * 0.05 : f < -0.3 && v > 1.6 ? Math.min(1, -f / 2) * 0.034 : 0;
      motor.gain.setTargetAtTime(v > 0.15 ? push : 0, t, 0.06);
      mid.frequency.setTargetAtTime(where === "tunnel" ? 330 : 420 + v * 42, t, 0.12);
      roll.gain.setTargetAtTime(v < 0.1 ? 0 : (0.006 + v * 0.0031) * (where === "tunnel" ? 2.1 : 1), t, 0.1);
      deep.gain.setTargetAtTime(v < 0.1 ? 0 : where === "bridge" ? 0.12 + v * 0.012 : where === "tunnel" ? 0.1 + v * 0.008 : v * 0.005, t, 0.08);
    },
    /** レールの つぎめ（台車 1 つぶん＝2 輪） */
    joint(v: number, k: number) {
      const t = t0();
      const p = Math.min(1, 0.25 + v / 15);
      for (const d of [0, Math.min(0.16, 1.5 / Math.max(3, v))]) {
        tone("sine", k % 2 ? 96 : 78, k % 2 ? 62 : 52, t + d, 0.22 * p, 0.005, 0.085);
        // 小さな スピーカーでも「ガタン ゴトン」と 聞こえる ように
        tone("triangle", k % 2 ? 262 : 196, k % 2 ? 175 : 131, t + d, 0.1 * p, 0.004, 0.055);
        hit(t + d, k % 2 ? 1500 : 1050, 1.5, 0.17 * p, 0.026);
      }
    },
    /** レバーの カチッ */
    notch(strong: boolean) {
      const t = t0();
      hit(t, 2500, 2, 0.5, 0.012);
      hit(t + 0.026, strong ? 1100 : 1700, 2, 0.4, 0.02);
      tone("triangle", strong ? 330 : 440, strong ? 220 : 330, t + 0.026, 0.08, 0.002, 0.03);
    },
    /** 空気の プシュー（long：ドアと 止まった とき） */
    air(v = 1, long = false) {
      const t = t0();
      hit(t, 4200, 0.5, 0.1 * v, long ? 0.42 : 0.2, 0.03);
      if (long) hit(t + 0.02, 1800, 0.7, 0.05 * v, 0.3, 0.02);
    },
    /** ドアの ゴロゴロ トン */
    door(at = 0) {
      const t = t0() + at;
      hit(t, 320, 0.8, 0.1, 0.4, 0.05);
      tone("sine", 120, 70, t + 0.44, 0.16, 0.01, 0.07);
    },
    /** 汽笛 プワン（echo：トンネルの 中） */
    horn(echo: boolean) {
      const t = t0();
      for (const [d, v] of echo ? ([[0, 1], [0.3, 0.45], [0.6, 0.2], [0.9, 0.09]] as const) : ([[0, 1]] as const)) {
        for (const [f, p] of [[392, 0.17], [494, 0.14], [784, 0.04]] as const) tone("sawtooth", f, f * 0.985, t + d, p * v, 0.22, 0.3, 0.035, 2200);
      }
    },
    /** ふみきり カン（bend：ちかづくと 高く、はなれると 低く） */
    ding(k: number, v: number, bend: number) {
      const t = t0();
      const f = (k % 2 ? 700 : 760) * bend;
      tone("sine", f, f * 0.998, t, 0.13 * v, 0.02, 0.28, 0.002);
      tone("sine", f * 2.76, f * 2.75, t, 0.045 * v, 0.005, 0.11, 0.002);
    },
    /** すれちがう でんしゃの ゴーッ */
    whoosh() {
      const t = t0();
      hit(t, 380, 0.5, 0.34, 1.5, 0.5);
      hit(t + 0.12, 1300, 0.6, 0.12, 1.1, 0.45);
      for (let i = 0; i < 6; i++) tone("sine", 92, 58, t + 0.38 + i * 0.17, 0.14, 0.005, 0.08);
    },
    /** 止まった ときの コトン（strong：ガクン） */
    stop(jolt: number) {
      const t = t0();
      tone("sine", 88, 46, t, Math.min(0.3, 0.07 + jolt * 0.06), 0.01, 0.14);
      hit(t + 0.04, 3600, 0.6, 0.06, 0.5, 0.06);
    },
    end() {
      const t = ctx.currentTime;
      for (const g of [motor, roll, deep]) {
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.05);
      }
      for (const n of [o1, o2, src]) n.stop(t + 0.35);
    },
  };
}
export type Voice = ReturnType<typeof createVoice>;
