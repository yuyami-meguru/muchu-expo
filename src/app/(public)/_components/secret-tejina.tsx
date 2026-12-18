"use client";

/*
 * しろの てじな（ひみつのホーム）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * 紙の 舞台で、てじなしの しろが 4 つの てじなを する。どれも 数の 決まりだけで できていて、どんな 答えでも かならず 当たる
 * （決まり・だんどりと その 証明は secret-tejina-data.ts、だいほん（進行係）は secret-tejina-engine.ts）。
 * - こころの すうじ（1〜31。ちいさい 子 むけは 1〜15）・おぼえた え（15 まいを 3 回 くばる）・ゆびで おにごっこ（3 × 3 の えの 上を 歩く）・きえた カード
 * - 見おわると［もう一回］［たねあかし］。たねあかしは おした ときだけ（3〜4 まいの 絵とき・うごく 図・れんしゅう）。
 *   こころの すうじ と きえた カードは［カードを 画像で ほぞん］（A4 に 印刷して、おうちの 人に できる）
 * - しろの おしばい：まちがえた カード・かってに とびだす つると うさぎ・目かくし・たいこ・8 色の けむり・紙の 子たちの はくしゅ。［とばす］で いつでも とばせる
 * - ゆびで おにごっこは、ゆびを えの 上に おいた まま もう 1 本で［うごいた！］を おせる（Go）。えの 上では ページを うごかさない
 * - ほうび：答えが 出て 0.8 秒後（それより 早く ページを はなれるなら そのとき）に track("tejina")・その てじなが はじめてなら addCoins(1)（paid で 1 回ずつ）。
 *   4 つの たねあかしを さいごまで 開いたら（さいごの 1 まいが 出て 0.8 秒後）unlock("tejina")
 * - 記録は その端末だけ（localStorage の muchu-tejina。{ v: 1, seen: 見た てじな, tane: たねを しった てじな, paid: コインを わたした てじな }）。
 *   読めない・書けない ブラウザでも あそべる
 * - うごきは CSS だけ（rAF なし）。画面の 外・ほかの タブでは ショーが 止まり、もどると つづきから。はじめは まくと ふだだけ（絵は 章が 近づいてから）
 * - 確かめる用（手元の 画面だけ）：window.__muchuTejina（state()・play(id)・tane(id, n)・auto(id, ひみつ, { small })＝おきゃくさんの まねを して しろの 答えを 返す）
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { makeBus, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import * as D from "./secret-tejina-data";
import type { Face, Rows, TrickId } from "./secret-tejina-data";
import { createShow, TANE, type Act, type Form, type Seen, type Sfx, type Table, type Ui } from "./secret-tejina-engine";
import { SoundSwitch } from "./secret-theater";
import "../secret-tejina.css";

const DEV = process.env.NODE_ENV !== "production";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const css = (v: Record<`--${string}`, string | number>) => v as CSSProperties;
/** ことばの まとまり（。！？、… の あと）ごとに 折りかえす。」の すぐ あとでは 折らない */
const Say = ({ t }: { t: string }) =>
  t
    .replace(/([。！？、…]) ?(?=[^」）。！？、…\s])/g, "$1\n")
    .replace(/」(?=[^！？。、…\s])/g, "」\u2060")
    .split("\n")
    .map((x, i) => (
      <span key={i} className="hs-tj-ph">
        {x}
      </span>
    ));
const FILE = { suuji: "tejina-kokoro-no-suuji.png", kieta: "tejina-kieta-card.png" } as const;

/* ───── 音（［音を出す］の 人だけ） ───── */

function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.07, at = 0) {
  ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, at + i * gap));
}
let hiss: AudioBuffer | null = null;
/** 雑音を ならべる：たいこの ドロドロ（だんだん 大きく）・ふーっと ふく 音 */
function noise(sec: number, every: number, len: number, hz: number, from: number, to: number) {
  const bus = makeBus();
  if (!bus) return;
  const ac = bus.node.context;
  if (!hiss) {
    hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = hz;
  f.Q.value = 0.8;
  f.connect(bus.node);
  for (let t = 0, i = 0; t < sec; t += every, i++) {
    const [s, g, at] = [ac.createBufferSource(), ac.createGain(), ac.currentTime + 0.02 + t];
    s.buffer = hiss;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime((from + ((to - from) * t) / sec) * (i % 2 ? 0.75 : 1), at + len * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(g).connect(f);
    s.start(at, (i * 0.137) % 0.4);
    s.stop(at + len + 0.02);
  }
  window.setTimeout(() => bus.stop(), (sec + len) * 1000 + 300);
}
const SOUND: Record<Sfx, () => void> = {
  open: () => (ring("swish", 0.4, [-5]), ring("bell", 0.4, [0, 4, 7, 12], 0.11, 0.15)),
  flick: () => ring("swish", 0.35, [2]),
  deal: () => ring("chip", 0.16, [0, 2, 4, 5, 7, 9, 11, 12], 0.075),
  gather: () => ring("chip", 0.16, [12, 11, 9, 7, 5, 4, 2, 0], 0.06),
  yes: () => ring("pop", 0.4, [7, 12]),
  no: () => ring("pop", 0.3, [5, 0]),
  ask: () => ring("pluck", 0.35, [9, 8], 0.12),
  sniff: () => ring("chip", 0.2, [12, 9, 12], 0.17),
  pop: () => ring("pop", 0.5, [0, 12], 0.06),
  oops: () => ring("pluck", 0.4, [4, 3, 2, -1], 0.17),
  blow: () => noise(0.5, 0.6, 0.9, 900, 0.5, 0.5),
  roll: () => noise(1.05, 0.042, 0.06, 230, 0.35, 1.1),
  smoke: () => (noise(0.1, 0.2, 0.35, 500, 0.9, 0.9), ring("bell", 0.3, [12, 14, 16, 19], 0.04)),
  tada: () => (ring("bell", 0.5, [0, 4, 7, 12], 0.09), ring("box", 0.4, [0, 4, 7, 12], 0, 0.42), noise(0.1, 0.2, 0.5, 5200, 0.5, 0.5)),
};

/* ───── その端末だけの 記録（localStorage の muchu-tejina） ───── */

const KEY = "muchu-tejina";
type Rec = { v: 1; seen: readonly TrickId[]; tane: readonly TrickId[]; paid: readonly TrickId[] };
const NO_REC: Rec = { v: 1, seen: [], tane: [], paid: [] };
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const ids = (x: unknown) => (Array.isArray(x) ? D.TRICK_IDS.filter((id) => x.includes(id)) : []);
    return { v: 1, seen: ids(o.seen), tane: ids(o.tane), paid: ids(o.paid) };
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
    // 書けない ブラウザでも、この ページの あいだは おぼえている
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const add = (a: readonly TrickId[], id: TrickId) => D.TRICK_IDS.filter((x) => x === id || a.includes(x));

/* ───── ショーと ごほうび ───── */

function createGame() {
  let live = "";
  const subs = new Set<() => void>();
  const owe = { track: 0, coins: 0, unlock: false };
  let payT = 0;
  const later = () => {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  };
  function payOut() {
    window.clearTimeout(payT);
    const o = { ...owe };
    owe.track = 0;
    owe.coins = 0;
    owe.unlock = false;
    for (let i = 0; i < o.track; i++) track("tejina");
    if (o.coins) addCoins(o.coins);
    if (o.unlock) unlock("tejina");
  }
  const show = createShow({
    live(t) {
      live = t === live ? `${t}\u00a0` : t;
      for (const f of subs) f();
    },
    sfx: (name) => {
      if (getSaved().sound) SOUND[name]();
    },
    calm,
    rand: () => Math.random(),
    done(id) {
      const r = getRec();
      owe.track++;
      if (!r.paid.includes(id)) owe.coins++;
      saveRec({ seen: add(r.seen, id), paid: add(r.paid, id) });
      later();
    },
  });
  /** たねあかし（さいごの 1 まいまで 開いたら「しった」） */
  function tane(id: TrickId, step = 0) {
    show.tane(id, step);
    if (step < TANE[id].length - 1) return;
    const r = getRec();
    const next = add(r.tane, id);
    if (next.length > r.tane.length) saveRec({ tane: next });
    if (next.length < D.TRICK_IDS.length) return;
    owe.unlock = true;
    later();
  }
  return {
    show,
    tane,
    payOut,
    live: () => live,
    subLive(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    /** 確かめる用：ひみつ（すうじ・カードの 番号・はじめの ます）を もった おきゃくさんで、さいごまで 通す */
    dev: {
      state: () => ({ ...show.get(), rec: getRec(), live }),
      play: (id: TrickId) => show.play(id),
      tane,
      async auto(id: TrickId, secret: number, o: { small?: boolean } = {}) {
        let at = secret;
        const walk: number[] = [secret];
        const r = await show.auto(
          id,
          (a, ui) => {
            const t = ui.table;
            if (a.k === "yesno" && t.k === "card") return t.nums.includes(secret) ? "yes" : "no";
            if (a.k === "col" && t.k === "cols") return (t.order.indexOf(secret) % 3) as 0 | 1 | 2;
            if (a.k === "step" && t.k === "grid")
              for (let n = a.n || D.lenOf(t.names[at]); n > 0; n--) {
                const ways = D.nearOf(at).filter((q) => !t.gone.includes(q));
                at = ways[Math.floor(Math.random() * ways.length)];
                walk.push(at);
              }
            return "ok";
          },
          o.small,
        );
        const ui = show.get();
        const hit = id === "suuji" ? r.n === secret : id === "e" ? r.at === secret : id === "oni" ? r.at === at : !r.cards?.some((c) => D.sameOf(c, ui.seen.first[secret]) === 3);
        return { id, secret, ok: r.ok, hit, said: ui.say, ...(id === "oni" ? { walk, script: ui.seen.script, sym: ui.seen.sym } : {}) };
      },
    },
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── しろ（てじなしの すがた）・紙の 子 ───── */

const MOOD: Record<Act, keyof typeof D.MOODS> = { idle: "base", bow: "happy", talk: "base", think: "think", cast: "wink", jump: "happy", shock: "shock", blind: "blind", sniff: "blind", blow: "blow", wink: "wink" };
const bodies = new Map<string, Rows>();
function bodyOf(act: Act): Rows {
  const m = MOOD[act];
  let b = bodies.get(m);
  if (!b) {
    const face = SPRITES.shiro.map((r, i) => D.MOODS[m][i] ?? r);
    b = D.over(D.over(D.over(Array(18).fill(".".repeat(20)), D.CAPE, 0, 10), face, 0, 0), D.CLASP, 4, 12);
    bodies.set(m, b);
  }
  return b;
}
const ARM: Rows = D.over(D.over(Array(12).fill(".".repeat(12)), D.WAND, 2, 0), D.HANDS, 0, 8);
/** 紙の 子：うれしい 顔・バンダナは c（CSS の color） */
const FRIEND: Rows = SPRITES.shiro.map((r, i) => D.MOODS.happy[i] ?? r).map((r, i) => (i === 4 ? r.replace(/w/g, "c") : i === 5 ? r.replace(/[wl]/g, "c") : i === 6 ? `kck${r.slice(3)}` : r));

function Shiro({ act, beat, hat }: { act: Act; beat: number; hat: boolean }) {
  return (
    <span key={beat} className="hs-tj-me" data-act={act} aria-hidden="true">
      <Pixels rows={bodyOf(act)} size={20} className="hs-tj-body" />
      {hat && <Pixels rows={D.HAT} size={15} className="hs-tj-hat" />}
      <Pixels rows={ARM} size={12} className="hs-tj-arm" />
    </span>
  );
}

/** ボタンの 行の 2 度おし よけ：おした すぐ あと（0.35 秒）は 数えない（ボタンが 入れかわって、つぎの しつもんに 見ないで 答えて しまうので） */
let pressAt = -1000;
function pressed() {
  const t = performance.now();
  if (t - pressAt < 350) return false;
  pressAt = t;
  return true;
}
/** 2 本目の ゆびでも おせる ボタン（1 本目は えの 上に おいた まま。2 本目の ゆびでは click が 来ない ブラウザが ある） */
function Go({ onGo, children }: { onGo: () => void; children: ReactNode }) {
  return (
    <button type="button" data-main="" className="hm-btn hm-btn--main hs-tj-go" onClick={onGo} onPointerUp={(e) => void (e.pointerType === "touch" && !e.isPrimary && pressed() && onGo())}>
      {children}
    </button>
  );
}

/* ───── つくえの 上（てじなの どうぐ） ───── */

/** くばる カード。form：pile かさねる・down うらがえし・up おもて・blow ふかれる。[c, r] は れつと だん */
function Cards({ cards, form, kind }: { cards: readonly { key: string; art: Rows; dye?: string; c: number; r: number; z: number }[]; form: Form; kind: "e" | "f" }) {
  return (
    <div className="hs-tj-deck" data-kind={kind} data-form={form} aria-hidden="true">
      {cards.map((x) => (
        <span key={x.key} className="hs-tj-pc" style={css({ "--c": x.c, "--r": x.r, "--z": x.z })}>
          <span className="hs-tj-flip">
            <span className="hs-tj-face" style={x.dye ? { color: x.dye } : undefined}>
              <Pixels rows={x.art} size={x.art[0].length} />
            </span>
            <i className="hs-tj-rear" />
          </span>
        </span>
      ))}
    </div>
  );
}

const faceKey = (f: Face) => `${f.a}${f.b}${f.c}`;
const dyeOf = (f: Face) => D.HEX[D.DYES[f.c][0]];

function TableView({ t, ui, game }: { t: Table; ui: Ui; game: Game }) {
  const { show } = game;
  if (t.k === "title")
    return (
      <p className="hs-tj-title" aria-hidden="true">
        {`てじな\u00a0その\u00a0${D.TRICK_IDS.indexOf(ui.id) + 1}`}
        <b>{D.nameOf(ui.id)}</b>
      </p>
    );
  if (t.k === "nums")
    return (
      <div className="hs-tj-board" data-max={t.max} onClick={show.hush}>
        <ol>
          {Array.from({ length: t.max }, (_, i) => (
            <li key={i}>{i + 1}</li>
          ))}
        </ol>
        <p>{t.max === 31 ? "おたんじょうびの 日でも いいよ" : "なんさいかな？ でも いいよ"}</p>
      </div>
    );
  if (t.k === "card")
    return (
      <div key={t.i} className="hs-tj-num" data-out={t.out} data-rev={t.rev || undefined} style={css({ "--dye": D.HEX[t.tint] })}>
        <p>
          <b>{`カード\u00a0${t.i + 1}`}</b>
          <span aria-hidden="true">
            {Array.from({ length: t.all }, (_, i) => (
              <i key={i} data-on={i <= t.i || undefined} />
            ))}
          </span>
        </p>
        <ul data-n={t.nums.length}>
          {t.nums.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    );
  if (t.k === "hat")
    return (
      <div className="hs-tj-out" data-on={t.n !== null || undefined}>
        {t.n !== null && (
          <b className="hs-tj-ans">
            <span>{t.n}</span>
          </b>
        )}
        <Pixels rows={D.HAT_UP} size={20} className="hs-tj-hatup" />
      </div>
    );
  if (t.k === "cols") {
    const col = ui.ask?.k === "col" && !ui.busy;
    return (
      <>
        <div className="hs-tj-cols" data-on={col || undefined} aria-hidden="true">
          {[0, 1, 2].map((c) => (
            <i key={c} onClick={col ? () => show.answer(c as 0 | 1 | 2) : show.hush} />
          ))}
        </div>
        <Cards
          kind="e"
          form={t.form}
          cards={t.pics.map((p, i) => {
            const z = t.order.indexOf(i);
            return { key: p, art: D.picOf(p), c: z % 3, r: Math.floor(z / 3), z };
          })}
        />
        {t.show && (
          <div key={t.show.pic} className="hs-tj-big" data-ok={t.show.ok || undefined} data-bye={t.show.bye || undefined}>
            <Pixels rows={t.show.pic === "しろ" ? SPRITES.shiro : D.picOf(t.show.pic)} size={16} />
            <b>{t.show.pic}</b>
          </div>
        )}
      </>
    );
  }
  if (t.k === "grid")
    return (
      <ul className="hs-tj-grid" aria-label={"えの ばん（3\u00a0だん、3\u00a0つずつ）"} data-first={(ui.ask?.k === "step" && !ui.ask.n) || undefined} data-win={t.win ?? undefined}>
        {t.names.map((k, q) => (
          <li key={k} aria-hidden={t.gone.includes(q) || undefined} data-gone={t.gone.includes(q) || undefined} data-win={t.win === q || undefined}>
            <Pixels rows={D.picOf(k)} size={16} />
            <b>{k}</b>
          </li>
        ))}
      </ul>
    );
  if (t.k === "faces")
    return (
      <div className="hs-tj-tap" onClick={show.hush}>
        <Cards
          kind="f"
          form={t.form}
          cards={t.cards.map((f, i) => ({ key: t.set + faceKey(f), art: D.faceArt(f), dye: dyeOf(f), c: t.set === "after" && i > 2 ? i - 2.5 : i % 3, r: Math.floor(i / 3), z: i }))}
        />
      </div>
    );
  return null;
}

/* ───── たねあかしの 絵 ───── */

const Cap = ({ t }: { t: string }) => (
  <p className="hs-tj-cap">
    <Say t={t} />
  </p>
);
const tintOf = (k: number) => css({ "--dye": D.HEX[[0, 2, 3, 4, 7][Math.log2(k)]] });
/** 小さい カード（いちばん 小さい すうじ＝カギに しるし） */
function Mini({ k, small, mark = true }: { k: number; small: boolean; mark?: boolean }) {
  return (
    <span className="hs-tj-mini" style={tintOf(k)}>
      {D.numsOf(k, small)
        .slice(0, 8)
        .map((n) => (
          <i key={n} data-key={(mark && n === k) || undefined}>
            {n}
          </i>
        ))}
    </span>
  );
}
/** れんしゅう：カードは いつも 1〜15 の ほう（すうじが ぜんぶ 見えるので、さがして たしかめられる） */
function Quiz({ game }: { game: Game }) {
  const [q] = useState(() => {
    const keys = D.shuffle(D.keysOf(true), Math.random).slice(0, 2 + Math.floor(Math.random() * 2));
    const n = D.sumOf(keys);
    const near = [n - 2, n - 1, n + 1, n + 2, n + 4].filter((x) => x > 0 && x <= D.maxOf(true));
    return { n, keys: keys.sort((a, b) => a - b), opts: [n, ...D.shuffle(near, Math.random).slice(0, 2)].sort((a, b) => a - b) };
  });
  const [got, setGot] = useState(0);
  const pick = (x: number) => {
    setGot(x);
    if (x === q.n) game.show.say(`せいかい！ ${q.keys.join(" + ")} で ${q.n}！ てじなしに なれたね。`, "jump");
    else game.show.say("おしい！ カードの いちばん 小さい すうじを ぜんぶ たしてみて。", "shock");
  };
  return (
    <div className="hs-tj-ill is-quiz">
      <Cap t="れんしゅう！" />
      <div className="hs-tj-minis">
        {q.keys.map((k) => (
          <Mini key={k} k={k} small mark={got !== 0} />
        ))}
      </div>
      <div className="hs-tj-opts" role="group" aria-label="しろの すうじは">
        {q.opts.map((x) => (
          <button key={x} type="button" className="hm-btn" data-got={got === x ? (x === q.n ? "ok" : "no") : undefined} onClick={() => pick(x)}>
            {x}
          </button>
        ))}
      </div>
    </div>
  );
}
/** 3 × 3 の 小さい ます（cell(q) の 中み。色は 2 色） */
const Nine = ({ cell, className = "" }: { cell: (q: number) => ReactNode; className?: string }) => (
  <span className={`hs-tj-nine ${className}`}>
    {Array.from({ length: 9 }, (_, q) => (
      <i key={q} data-warm={D.isWarm(q) || undefined}>
        {cell(q)}
      </i>
    ))}
  </span>
);
function Pair({ seen, game, all }: { seen: Seen; game: Game; all: boolean }) {
  const [on, setOn] = useState(-1);
  const look = (i: number) => {
    setOn(i);
    game.show.say(`「${D.faceName(seen.first[i])}」は… 下に ないね！`, "wink");
  };
  return (
    <div className="hs-tj-ill hs-tj-pair" data-all={all || undefined}>
      <p>{"さいしょの 6\u00a0まい"}</p>
      <div>
        {seen.first.map((f, i) => (
          <button key={faceKey(f)} type="button" aria-label={D.faceName(f)} aria-pressed={on === i} data-x={all || on === i || undefined} style={{ color: dyeOf(f) }} onClick={() => look(i)}>
            <Pixels rows={D.faceArt(f)} size={18} />
          </button>
        ))}
      </div>
      <p>{"あとの 5\u00a0まい"}</p>
      <div>
        {seen.after.map((f) => (
          <span key={faceKey(f)} role="img" aria-label={D.faceName(f)} style={{ color: dyeOf(f) }}>
            <Pixels rows={D.faceArt(f)} size={18} />
          </span>
        ))}
      </div>
    </div>
  );
}
/** 3 れつ × 5 だんの うち、えの いる ところ（あつめた かずごと） */
const WHERE: readonly (readonly number[])[] = [[5, 6, 7, 8, 9], [6, 7, 8], [7]];

function Tane({ ui, game, save }: { ui: Ui; game: Game; save: ReactNode }) {
  const { id, step, seen } = ui;
  if (id === "suuji") {
    const keys = D.keysOf(seen.small);
    if (step === 0)
      return (
        <div className="hs-tj-ill">
          <div className="hs-tj-minis is-big">
            {keys.map((k) => (
              <Mini key={k} k={k} small={seen.small} />
            ))}
          </div>
        </div>
      );
    if (step === 1) {
      return (
        <div className="hs-tj-ill">
          <Cap t="「ある」の カードだけ あつめて、たしざん！" />
          <p className="hs-tj-eq">
            {keys
              .filter((k) => seen.n & k)
              .map((k) => (
                <span key={k} className="hs-tj-key" style={tintOf(k)}>
                  {k}
                </span>
              ))}
          </p>
          <p className="hs-tj-sum">
            ＝<b>{seen.n}</b>
          </p>
        </div>
      );
    }
    if (step === 2) return <Quiz game={game} />;
    return (
      <div className="hs-tj-ill">
        <ol className="hs-tj-how">
          <li>{"カードを 1\u00a0まいずつ 見せて「ある？」と きく"}</li>
          <li>「ある」の カードの 左上の すうじを たす</li>
          <li>たした すうじが、心の すうじ！</li>
        </ol>
        {save}
      </div>
    );
  }
  if (id === "e") {
    if (step === 0)
      return (
        <div className="hs-tj-ill">
          <div className="hs-tj-sand" aria-hidden="true">
            {[0, 2, 1].map((g, c) =>
              [0, 1, 2, 3, 4].map((r) => (
                <i key={`${c}${r}`} data-on={g === 1 || undefined} style={css({ "--c": c, "--r": r, "--z": g * 5 + r })}>
                  {g === 1 && r === 1 ? "★" : ""}
                </i>
              )),
            )}
          </div>
          <Cap t="きいろの れつを、まん中に サンドイッチ！" />
        </div>
      );
    if (step === 1)
      return (
        <div className="hs-tj-ill">
          <div className="hs-tj-where">
            {WHERE.map((w, r) => (
              <span key={r}>
                <span>
                  {Array.from({ length: 15 }, (_, i) => (
                    <i key={i} data-on={w.includes(i) || undefined} />
                  ))}
                </span>
                <b>{nb(r + 1, "かい")}</b>
              </span>
            ))}
          </div>
        </div>
      );
    if (step === 2)
      return (
        <div className="hs-tj-ill">
          <div className="hs-tj-fan" aria-hidden="true">
            {Array.from({ length: 15 }, (_, i) => (
              <i key={i} style={css({ "--i": i - 7 })} data-on={i === 7 || undefined}>
                {i === 7 ? "★" : i + 1}
              </i>
            ))}
          </div>
          <Cap t={"上から かぞえても、下から かぞえても、8\u00a0まいめ！"} />
        </div>
      );
    return (
      <div className="hs-tj-ill">
        <ol className="hs-tj-how">
          <li>{"カード 15\u00a0まいを、3\u00a0れつに 1\u00a0まいずつ じゅんに くばる"}</li>
          <li>「どの れつに ある？」と きいて、その れつを まん中に はさんで あつめる</li>
          <li>{"3\u00a0かい くりかえしたら、8\u00a0まいめを めくる！"}</li>
        </ol>
      </div>
    );
  }
  if (id === "oni") {
    const steps = D.scriptOf(seen.script, seen.sym);
    if (step === 0)
      return (
        <div className="hs-tj-ill">
          <Nine className="is-hop" cell={(q) => (q === 4 ? <Pixels rows={D.FINGER} size={13} className="hs-tj-finger" /> : null)} />
          <Cap t="オレンジ → 水色 → オレンジ → 水色…" />
        </div>
      );
    if (step === 1)
      return (
        <div className="hs-tj-ill">
          <Nine
            className="is-len"
            cell={(q) => (
              <>
                {seen.names[q]}
                <b>{D.lenOf(seen.names[q])}</b>
              </>
            )}
          />
          <Cap t={"オレンジは 2\u00a0か\u00a04、水色は 3。どこからでも オレンジに つく！"} />
        </div>
      );
    if (step === 2)
      return (
        <div className="hs-tj-ill">
          <div className="hs-tj-odd">
            {[1, 2, 3, 4].map((n) => (
              <span key={n}>
                <i data-warm={n % 2 === 0 || undefined} />
                <b>{nb(n, "かい")}</b>
              </span>
            ))}
          </div>
          <Cap t="オレンジの ますから うごくと、こうなるよ！" />
        </div>
      );
    return (
      <div className="hs-tj-ill">
        <ol className="hs-tj-memo">
          {steps.map((s, i) => {
            const was = steps.slice(0, i).flatMap((x) => x.out);
            return (
              <li key={i}>
                <b>{s.move ? nb(s.move, "かい") : "名まえ"}</b>
                <Nine className="is-memo" cell={(q) => (s.out.includes(q) ? <em>×</em> : was.includes(q) ? <s /> : null)} />
              </li>
            );
          })}
        </ol>
        <Cap t="うごいて もらってから、×の えを とってね。" />
      </div>
    );
  }
  if (step < 2) return <Pair key={step} seen={seen} game={game} all={step === 1} />;
  return (
    <div className="hs-tj-ill">
      <ol className="hs-tj-how">
        <li>{"6\u00a0まいを 見せて、1\u00a0まい おぼえて もらう"}</li>
        <li>{"うらがえして、こっそり あとの 5\u00a0まいと とりかえる"}</li>
        <li>{"5\u00a0まいを 見せて「きえたでしょ？」"}</li>
      </ol>
      {save}
    </div>
  );
}

/* ───── 舞台の まわり ───── */

/** えらぶ ふだ（まくの 前）。絵は 章が 近づいてから */
function Posters({ rec, ready, start }: { rec: Rec; ready: boolean; start: (id: TrickId) => void }) {
  const icon: Record<TrickId, ReactNode> = {
    suuji: (
      <>
        <b>7</b>
        <Pixels rows={D.HAT_UP} size={60} />
      </>
    ),
    e: <Pixels rows={D.picOf("ねこ")} size={48} />,
    oni: <Pixels rows={D.FINGER} size={48} />,
    kieta: <b>？</b>,
  };
  return (
    <ul className="hs-tj-posts">
      {D.TRICK_IDS.map((id, i) => (
        <li key={id}>
          <button type="button" data-id={id} data-main={i === 0 ? "" : undefined} onClick={() => start(id)}>
            <span className="hs-tj-ic" aria-hidden="true">
              {ready && icon[id]}
            </span>
            <span className="hs-tj-pn">
              {D.NAMES[id][0]} <span className="keep">{D.NAMES[id][1]}</span>
            </span>
            {rec.seen.includes(id) && <span className="hs-tj-ok">{rec.tane.includes(id) ? "★ たね" : "見た！"}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

const Dots = ({ n, on }: { n: number; on: number }) => (
  <span className="hs-tj-dots" aria-hidden="true">
    {Array.from({ length: n }, (_, i) => (
      <i key={i} data-on={i <= on || undefined} />
    ))}
  </span>
);

/* ───── 画面 ───── */

export function SecretTejina() {
  const rec = useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
  const [game] = useState(createGame);
  const { show } = game;
  const ui = useSyncExternalStore(show.subscribe, show.get, show.get);
  const live = useSyncExternalStore(game.subLive, game.live, () => "");
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState("");
  const [shown, setShown] = useState("");
  const [making, setMaking] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  /** キーボードで あそんでいる（ボタンが 入れかわったら、つぎの ボタンへ フォーカス） */
  const kb = useRef(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const prep = () => setReady(true);
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(prep, { timeout: 400 }) : window.setTimeout(prep, 60));
    const ios: IntersectionObserver[] = [];
    if (typeof IntersectionObserver === "undefined") soon();
    else {
      const near = new IntersectionObserver((es) => void (es[es.length - 1].isIntersecting && (near.disconnect(), soon())), { rootMargin: "600px 0px" });
      const far = new IntersectionObserver((es) => show.hold("far", !es[es.length - 1].isIntersecting));
      near.observe(box);
      far.observe(box);
      ios.push(near, far);
    }
    const onVis = () => show.hold("hide", document.hidden);
    const off = on((e) => void (e.type === "play" && show.hold("play", true)));
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", game.payOut);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuTejina = game.dev;
    return () => {
      for (const io of ios) io.disconnect();
      off();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", game.payOut);
      if (DEV) delete wnd.__muchuTejina;
      show.cut();
      game.payOut();
    };
  }, [game, show]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const a = document.activeElement;
    if (!kb.current || !box || (a && a !== document.body)) return;
    box.querySelector<HTMLElement>("[data-main]")?.focus({ preventScroll: true });
  }, [ui.ask, ui.scr, ui.skip, ui.step, ui.held]);

  useEffect(() => () => void (shown && URL.revokeObjectURL(shown)), [shown]);

  /**
   * はこを 画面に 入れる（入っていれば 動かない。字が 大きいと、場面で 高さが かわる）。上の 章が 組み立つ あいだは、ずれを 直す 動き
   * （secret-later の scrollBy）が なめらかな 動きを 止めてしまうので、2.4 秒後まで 見直す。人が さわったら、もう 動かさない
   */
  const see = () => {
    const go = () => {
      const box = boxRef.current;
      if (!box) return;
      const pad = getComputedStyle(document.documentElement);
      // 画面より 高い とき（小さい スマホで 字を 大きく している）は、下の ボタンの 行を 見せる
      const tall = box.offsetHeight - 20 > window.innerHeight - parseFloat(pad.scrollPaddingTop) - parseFloat(pad.scrollPaddingBottom);
      box.scrollIntoView({ block: tall ? "end" : "nearest", behavior: calm() ? "auto" : "smooth" });
    };
    const evs = ["pointerdown", "touchmove", "wheel", "keydown"] as const;
    const stop = () => {
      window.clearInterval(t);
      for (const e of evs) window.removeEventListener(e, stop, true);
    };
    let n = 0;
    const t = window.setInterval(() => {
      go();
      if (++n === 4) stop();
    }, 600);
    for (const e of evs) window.addEventListener(e, stop, { capture: true, passive: true });
    // つぎの 場面が 描かれて、高さが 決まってから
    window.requestAnimationFrame(go);
  };
  const start = (id: TrickId) => {
    setSaved("");
    show.play(id);
    see();
  };
  const tane = (id: TrickId, step = 0) => {
    setSaved("");
    game.tane(id, step);
    see();
  };
  const all = rec.tane.length === D.TRICK_IDS.length;
  const home = () => {
    setSaved("");
    show.menu(all ? "あなたは もう、りっぱな てじなしだね！" : undefined);
    see();
  };

  /** カードの 画像：スマホは 共有の 画面（なければ 長押しで 保存する 札）、パソコンは ダウンロード */
  const save = async (kind: "suuji" | "kieta") => {
    if (making) return;
    setMaking(true);
    setSaved("");
    try {
      const font = (headRef.current ? getComputedStyle(headRef.current).fontFamily : "") || "sans-serif";
      try {
        await Promise.race([document.fonts.load(`48px ${font}`, D.SHEET_TEXT), new Promise((ok) => window.setTimeout(ok, 1500))]);
      } catch {
        // 字の 形が 読めなければ、いつもの 字で
      }
      const cv = D.sheetOf(kind, ui.seen.small, font, ui.seen);
      const b = await new Promise<Blob | null>((ok) => (cv ? cv.toBlob(ok, "image/png") : ok(null)));
      if (!b) throw new Error("png");
      const file = typeof File === "function" ? new File([b], FILE[kind], { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `しろの てじな「${D.nameOf(kind)}」の カード` });
          setSaved("画像を、共有の 画面に 出しました。");
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(b));
        setSaved("画像を 出しました。長押しして 保存してね。");
        return;
      }
      const url = URL.createObjectURL(b);
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE[kind] });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setSaved(`画像を 保存しました（${FILE[kind]}）。`);
    } catch {
      setSaved("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setMaking(false);
    }
  };

  /** 長押しの 札を とじて、ほぞんの ボタンへ もどる */
  const shut = () => {
    setShown("");
    boxRef.current?.querySelector<HTMLElement>(".hs-tj-save button")?.focus({ preventScroll: true });
  };

  const { ask, scr, id, step } = ui;
  const last = TANE[id].length - 1;
  const main = "hm-btn hm-btn--main";
  /** 広い 画面で、しろの 足もとの ふだに 出す（だれの ばんか） */
  const turn = scr === "menu" ? "いらっしゃい！" : scr === "tane" ? "たねあかし" : scr === "end" ? "だいせいこう！" : scr === "oops" || (ask && !ui.busy) ? "あなたの\u00a0ばん" : "しろの\u00a0ばん";

  return (
    <section className="hm-sec hs-tj" aria-labelledby="hs-tj-h">
      <div className="hm-wrap">
        <h2 ref={headRef} id="hs-tj-h" className="hm-h2 px-title">
          しろの<wbr />てじな
        </h2>
        <p className="hm-lead">
          <span className="keep">{"しろが、あなたの 心を"}</span>{" "}
          <span className="keep">{"あてちゃうよ。"}</span>
          <span className="keep">{"たねも おしえてあげる！"}</span>
        </p>

        <div className="hs-tj-game">
          <div
            ref={boxRef}
            className="hs-tj-box"
            data-scr={scr}
            data-held={ui.held || undefined}
            onClickCapture={(e) => {
              kb.current = e.detail === 0;
              primeAudio();
            }}
          >
            <div className="hs-tj-stage" role="group" aria-label="しろの 舞台">
              <div className="hs-tj-scene">
                <button type="button" className="hs-tj-shiro" aria-label="しろ" onClick={show.poke}>
                  <Shiro act={ui.act} beat={ui.beat} hat={ui.table.k !== "hat" || scr === "tane"} />
                  {scr === "menu" && ui.pop && <Pixels key={ui.beat} rows={D.picOf(ui.pop)} size={16} className="hs-tj-pop" />}
                </button>
                <p className="hs-tj-say" aria-hidden="true">
                  <span key={ui.beat}>
                    <Say t={ui.say} />
                  </span>
                </p>
              </div>
              <div className="hs-tj-table">
                {scr === "tane" ? (
                  <Tane
                    ui={ui}
                    game={game}
                    save={
                      (id === "suuji" || id === "kieta") && (
                        <div className="hs-tj-save">
                          <button type="button" className="hm-btn" aria-disabled={making} onClick={() => void save(id)}>
                            {making ? "つくっています…" : "カードを 画像で ほぞん"}
                          </button>
                          <p role="status">{saved}</p>
                        </div>
                      )
                    }
                  />
                ) : (
                  <TableView t={ui.table} ui={ui} game={game} />
                )}
                {scr === "oops" && (
                  <p className="hs-tj-big" aria-hidden="true">
                    <b className="is-q">？</b>
                  </p>
                )}
                {scr === "show" && ui.pop && <Pixels rows={D.picOf(ui.pop)} size={16} className="hs-tj-pop" />}
                {ui.roll && (
                  <span className="hs-tj-drum" aria-hidden="true">
                    <b>ドロドロドロ…</b>
                    <Pixels rows={D.DRUM} size={16} />
                  </span>
                )}
                {ui.bunny && <Pixels rows={D.BUNNY} size={16} className="hs-tj-bunny" />}
                {ui.crane > 0 && <Pixels key={`c${ui.crane}`} rows={SPRITES.origami} size={13} className="hs-tj-crane" />}
                {ui.smoke > 0 && (
                  <span key={`s${ui.smoke}`} className="hs-tj-smoke" aria-hidden="true">
                    {D.HEX.map((h, i) => (
                      <i key={h} style={css({ "--h": h, "--a": `${i * 45}deg`, "--i": i })} />
                    ))}
                  </span>
                )}
                {scr === "end" && (
                  <div key={`f${ui.cheer}`} className="hs-tj-cheer" data-low={id === "kieta" || undefined} aria-hidden="true">
                    {D.HEX.map((h, i) => (
                      <span key={h} style={{ ...css({ "--i": i }), color: h }}>
                        <Pixels rows={FRIEND} size={18} />
                      </span>
                    ))}
                    {Array.from({ length: 14 }, (_, i) => (
                      <i key={i} style={css({ "--h": D.HEX[i % 8], "--i": i, "--x": `${(i * 37 + 9) % 100}%` })} />
                    ))}
                  </div>
                )}
              </div>
              <span className="hs-tj-cur" data-side="l" aria-hidden="true" />
              <span className="hs-tj-cur" data-side="r" aria-hidden="true" />
              <div className="hs-tj-top">
                {scr !== "menu" && (
                  <button type="button" className="hs-tj-back" onClick={home}>
                    <span>もどる</span>
                  </button>
                )}
                <b aria-hidden="true">{scr === "menu" ? "てじな ショー" : `${D.nameOf(id)}${scr === "tane" ? "の たね" : ""}`}</b>
              </div>
              {scr === "menu" && <Posters rec={rec} ready={ready} start={start} />}
            </div>

            <div
              className="hs-tj-act"
              data-turn={turn}
              onClickCapture={(e) => void (pressed() || e.stopPropagation())}
              onKeyDown={(e) => void (e.repeat && e.key === "Enter" && e.preventDefault())}
            >
              {ui.held === "play" ? (
                <button key="resume" type="button" data-main="" className={main} onClick={() => show.hold("play", false)}>
                  つづきを 見る
                </button>
              ) : scr === "menu" ? (
                <p className="hs-tj-tip">ふだを おしてね。ぜんぶ ほんとうに 当たるよ！</p>
              ) : scr === "end" || scr === "oops" ? (
                <>
                  {scr === "end" && id !== "kieta" && (
                    <button key="no" type="button" className="hm-btn hs-tj-undo" onClick={() => show.wrong(id)}>
                      あれ？ ちがうよ
                    </button>
                  )}
                  <button key="again" type="button" data-main={scr === "oops" ? "" : undefined} className={scr === "oops" ? main : "hm-btn"} onClick={() => start(id)}>
                    もう一回
                  </button>
                  {scr === "end" && (
                    <button key="tane" type="button" data-main="" className={main} onClick={() => tane(id)}>
                      たねあかし
                    </button>
                  )}
                </>
              ) : scr === "tane" ? (
                <>
                  <button key="prev" type="button" className="hm-btn" aria-disabled={step === 0} onClick={() => void (step > 0 && tane(id, step - 1))}>
                    まえ
                  </button>
                  <Dots n={last + 1} on={step} />
                  {step < last ? (
                    <button key="next" type="button" data-main="" className={main} onClick={() => tane(id, step + 1)}>
                      つぎ
                    </button>
                  ) : (
                    <button key="fin" type="button" data-main="" className={main} onClick={home}>
                      おしまい
                    </button>
                  )}
                </>
              ) : ui.skip ? (
                <button key="skip" type="button" data-main="" className="hm-btn hs-tj-skip" onClick={show.skip}>
                  とばす
                </button>
              ) : ask?.k === "ok" ? (
                <>
                  {ask.small && (
                    <button key="small" type="button" className="hm-btn hs-tj-sw" aria-pressed={ui.small} onClick={show.small}>
                      <i aria-hidden="true" />
                      <span>
                        <span className="keep">ちいさい 子</span> <span className="keep">むけ</span> <span className="keep">{"（15\u00a0まで）"}</span>
                      </span>
                    </button>
                  )}
                  <Go key="ok" onGo={() => show.answer("ok")}>
                    {ask.label}
                  </Go>
                </>
              ) : ask?.k === "yesno" ? (
                <>
                  {ask.back && (
                    <button key="back" type="button" className="hm-btn hs-tj-undo" aria-label={"1\u00a0つ まえの カードに もどる"} aria-disabled={ui.busy} onClick={() => show.answer("back")}>
                      まえの カード
                    </button>
                  )}
                  <button key="yes" type="button" data-main="" className={main} aria-disabled={ui.busy} onClick={() => show.answer("yes")}>
                    ある
                  </button>
                  <button key="no" type="button" className="hm-btn" aria-disabled={ui.busy} onClick={() => show.answer("no")}>
                    ない
                  </button>
                </>
              ) : ask?.k === "col" && ui.table.k === "cols" ? (
                [0, 1, 2].map((c) => (
                  <button key={c} type="button" data-main={c === 0 ? "" : undefined} data-col={c} className="hm-btn" aria-label={`${["左", "まん中", "右"][c]}の れつ：${ui.table.k === "cols" ? D.colOf(ui.table.order, c).map((i) => (ui.table.k === "cols" ? ui.table.pics[i] : "")).join("、") : ""}`} onClick={() => show.answer(c as 0 | 1 | 2)}>
                    ここ！
                  </button>
                ))
              ) : ask?.k === "step" ? (
                <>
                  <span className="hs-tj-dir" aria-hidden="true">
                    <i />
                  </span>
                  <span className="hs-tj-cnt">
                    たて・よこに
                    <b>{ask.n ? nb(ask.n, "かい") : "文字の かず"}</b>
                  </span>
                  <Go key="step" onGo={() => show.answer("ok")}>
                    うごいた！
                  </Go>
                </>
              ) : null}
            </div>
          </div>

          <div className="hs-tj-side">
            <div className="hs-tj-note">
              <h3>たね ノート</h3>
              <ul>
                {D.TRICK_IDS.map((x) => {
                  const [seen, got] = [rec.seen.includes(x), rec.tane.includes(x)];
                  return (
                    <li key={x} data-got={got || undefined}>
                      <button type="button" aria-disabled={!seen && !got} onClick={() => void ((seen || got) && tane(x))}>
                        <b>{D.nameOf(x)}</b>
                        <span>{got ? "★ しってる" : seen ? "たねを 見る" : "？？？"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {all ? (
                <>
                  <p>てじなしの やくそく</p>
                  <ol>
                    <li>やる まえに たねを 言わない</li>
                    <li>おなじ 人に つづけて やらない</li>
                    <li>にっこり わらう！</li>
                  </ol>
                </>
              ) : (
                <p>{`たねを ${nb(4, "つ")} あつめると、しろの でしに なれるよ。`}</p>
              )}
            </div>
            <SoundSwitch className="hs-tj-sound" />
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {live}
        </p>

        {shown && (
          <div className="hs-tj-shown" role="dialog" aria-modal="true" aria-label="保存する 画像" onKeyDown={(e) => (e.key === "Escape" ? shut() : e.key === "Tab" && e.preventDefault())}>
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt={`てじな「${D.nameOf(id)}」の カードの 画像`} />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に 保存」などを えらんでね。</span>
              </p>
              <button type="button" className={main} autoFocus onClick={shut}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
