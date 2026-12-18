"use client";

/*
 * 夢中いろみくじ（ひみつのホーム）。押すと、白いバンダナが 8 色をくるくる回って、今日のあなたの色が出る。
 * 2026-11-30 ユーザー「限界まで面白さやギミックの追加をお願いします！！」→「同じ白から、それぞれの色へ。」のバンダナで、みくじ。
 * - 引くと、バンダナが 8 色を回りながら、だんだんゆっくりになって止まる（約 1.4 秒。音を出す設定なら、音が駆け上がって鐘）。
 *   動きを減らす設定では、回さずにすぐ出す
 * - 出た色：色の名前と音（8 色＝ドレミファソラシド）・ひとこと（色ごとに 2 つ）・ラッキーな小物
 * - 半分は、出ていない色から選ぶ（8 色そろえられるように）。続けて同じ色は出さない
 * - ごくまれに「白」（ひみつの色。白紙＝何色にでもなれる日。出た色の数には入らない）
 * - 出た色は、その端末の記録に残す。はじめて引くと、ひみつ「夢中いろみくじ」。8 色そろうと、ひみつ「8 色そろった」
 * - ［この色で、キャンバスに描く］出た色を選んだ状態で、上の白紙のキャンバスへ（secret-paint.tsx が PAINT_COLOR_EVENT を聞く）
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { goTo, openSection } from "./secret-later-core";
import { COLOR_NAMES, DYES, NOTE_NAMES, PAINT_COLOR_EVENT } from "./secret-paint-engine";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock, update, useSaved } from "./secret-store";
import { countUp } from "./secret-together";
import "../secret-play.css";

/** ひみつの白（8 色のあとの番号） */
const WHITE = 8;

/** ひとこと（色ごとに 2 つ。赤・オレンジ・黄・緑・水色・青・紫・ピンク、さいごが白） */
const MESSAGES: readonly (readonly [string, string])[] = [
  [
    "好きなものの話を、だれかにしてみよう。あなたの熱い気持ちが、だれかの「夢中」に火をつけるかも。",
    "「やってみたい」と思ったら、まず 1 歩。その 1 歩が、新しい物語の 1 ページ目になります。",
  ],
  [
    "だれかといっしょに笑うと、楽しさは 2 倍。今日は、身近な人に「おもしろいね」を伝えてみよう。",
    "元気がわいてくる日。好きな音楽をかけて、体を動かしてみよう。わくわくが、まわりにも広がります。",
  ],
  [
    "ひらめきが光る日。思いついたことは、すぐにメモしよう。白紙のノートが、宝の地図になるかも。",
    "「なんで？」「どうして？」を大切に。気になったことを調べると、新しい「好き」に出会えます。",
  ],
  [
    "あせらなくて大丈夫。毎日すこしずつ続けたことが、いつか大きな木に育ちます。",
    "外の空気をすって、空を見上げてみよう。気持ちが軽くなって、いい考えがうかびます。",
  ],
  [
    "いつもとちがう道を歩いてみよう。見なれた町にも、すてきな発見がかくれています。",
    "すなおな気持ちを、ことばにしてみよう。「ありがとう」のひとことが、だれかの心を晴れにします。",
  ],
  [
    "ひとつのことに、じっくり向き合える日。夢中になれる時間を、大切にしよう。",
    "本や音楽の世界へ、旅に出てみよう。物語の中で、次の「好き」があなたを待っています。",
  ],
  [
    "人とちがうところは、あなただけの色。今日は、あなたらしさがいちばん光る日です。",
    "ふしぎなことに出会えるかも。わくわくした気持ちを、白紙に書きとめておこう。",
  ],
  [
    "やさしい気持ちが広がる日。だれかの「がんばったね」を見つけて、伝えてみよう。",
    "好きなものを、好きと言ってみよう。あなたの「大好き」が、まわりの人の心をあたためます。",
  ],
  [
    "今日は、白紙の日。何色にでもなれる、はじまりの日です。",
    "まっ白なページに、あなただけの物語を書きはじめよう。どんな色になるかは、これからのお楽しみ。",
  ],
];

const LUCKY: readonly { sprite: SpriteName; name: string }[] = [
  { sprite: "controller", name: "ゲーム機" },
  { sprite: "camera", name: "カメラ" },
  { sprite: "guitar", name: "ギター" },
  { sprite: "sneaker", name: "スニーカー" },
  { sprite: "skate", name: "スケボー" },
  { sprite: "note", name: "音符" },
  { sprite: "paint", name: "絵の具" },
  { sprite: "trophy", name: "トロフィー" },
  { sprite: "crown", name: "王冠" },
  { sprite: "cube", name: "ブロック" },
  { sprite: "ball", name: "ボール" },
];

/** 色が変わる間（ミリ秒。だんだんゆっくり）。止まるまでの合わせて約 1.4 秒 */
const GAPS = [60, 60, 65, 70, 75, 85, 95, 110, 130, 155, 185, 225];

type Result = { i: number; msg: string; item: number; fresh: boolean; no: number };
type Bit = { dx: number; dy: number; r: number; c: string; s: number; d: number };

const nameOf = (i: number) => (i === WHITE ? "白" : COLOR_NAMES[i]);
/** 白は、音の前の静けさ（休符） */
const noteOf = (i: number) => (i === WHITE ? "休符" : NOTE_NAMES[i]);
const colorOf = (i: number) => (i === WHITE || i < 0 ? "#ffffff" : DYES[i]);
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 色を選ぶ。半分は出ていない色から。前と同じ色は出さない。2 色そろったあとは、ごくまれに白 */
function drawColor(got: readonly number[], last: number) {
  if (got.length >= 2 && last !== WHITE && Math.random() < 0.04) return WHITE;
  const all = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => i !== last);
  const rest = all.filter((i) => !got.includes(i));
  const pool = rest.length && Math.random() < 0.5 ? rest : all;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function SecretMikuji() {
  const saved = useSaved();
  const got = DYES.map((_, i) => saved.mikuji.includes(i));
  const n = got.filter(Boolean).length;
  const [phase, setPhase] = useState<"idle" | "spin" | "done">("idle");
  /** いまバンダナに出ている色（-1 は白い「？」） */
  const [shown, setShown] = useState(-1);
  /** 色が変わるたびに増やす（はねる動きを、始めからにする） */
  const [tick, setTick] = useState(0);
  const [res, setRes] = useState<Result | null>(null);
  const [burst, setBurst] = useState<{ k: number; bits: Bit[] } | null>(null);
  /** 8 色そろったときの波（そろえた、その 1 回だけ） */
  const [wave, setWave] = useState(false);
  const [said, setSaid] = useState("");
  const timers = useRef<number[]>([]);
  const last = useRef(-1);
  const draws = useRef(0);

  useEffect(() => {
    const ts = timers.current;
    return () => {
      for (const t of ts) window.clearTimeout(t);
    };
  }, []);

  const later = (ms: number, f: () => void) => {
    timers.current.push(window.setTimeout(f, ms));
  };

  const finish = (r: Result, sound: boolean, still: boolean) => {
    const before = getSaved().mikuji;
    const had8 = DYES.every((_, i) => before.includes(i));
    setPhase("done");
    setShown(r.i);
    setTick((t) => t + 1);
    setRes(r);
    if (r.i !== WHITE) update((s) => (s.mikuji.includes(r.i) ? s : { ...s, mikuji: [...s.mikuji, r.i] }));
    unlock("mikuji");
    // v0.33.0：みんなの数にも足す（secret-together.tsx）
    countUp("mikuji");
    track("mikuji");
    const now8 = DYES.every((_, i) => getSaved().mikuji.includes(i));
    if (now8) unlock("mikuji8");
    const done8 = now8 && !had8;
    if (done8) setWave(true);
    // 色の紙ふぶき（白は 8 色で）
    if (!still) {
      const bits: Bit[] = Array.from({ length: 18 }, (_, k) => {
        const a = (k / 18) * Math.PI * 2 + Math.random() * 0.5;
        const d = 74 + Math.random() * 64;
        const c = r.i === WHITE ? DYES[k % 8] : k % 3 === 0 ? "#ffffff" : k % 5 === 0 ? "#f7d03a" : DYES[r.i];
        return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 18, r: Math.round((Math.random() - 0.5) * 540), c, s: 6 + Math.floor(Math.random() * 3) * 2, d: Math.round(Math.random() * 80) };
      });
      setBurst((b) => ({ k: (b?.k ?? 0) + 1, bits }));
    }
    if (sound) {
      if (r.i === WHITE) [0, 4, 7, 12, 16].forEach((x, k) => playNote({ n: x, kind: "bell", v: 0.32 }, undefined, undefined, k * 0.09));
      else {
        const x = SCALE[r.i];
        playNote({ n: x, kind: "bell", v: 0.5 });
        [x, x + 4, x + 7].forEach((y, k) => playNote({ n: y, kind: "box", v: 0.3 }, undefined, undefined, 0.12 + k * 0.08));
      }
      // 8 色そろった：ドレミファソラシドを駆け上がる
      if (done8) SCALE.forEach((x, k) => playNote({ n: x + 12, kind: "box", v: 0.32 }, undefined, undefined, 0.5 + k * 0.07));
    }
    setSaid(
      `${r.no} 回目。${nameOf(r.i)}（${noteOf(r.i)}）が出ました。${r.fresh ? "はじめて出た色です。" : ""}${r.msg} ラッキーな小物は、${LUCKY[r.item].name}。${done8 ? "8 色そろいました！" : ""}`,
    );
  };

  const draw = () => {
    if (phase === "spin") return;
    primeAudio();
    const s = getSaved();
    const i = drawColor(s.mikuji, last.current);
    last.current = i;
    draws.current += 1;
    const r: Result = { i, msg: MESSAGES[i][Math.floor(Math.random() * 2)], item: Math.floor(Math.random() * LUCKY.length), fresh: i !== WHITE && !s.mikuji.includes(i), no: draws.current };
    const sound = s.sound;
    setWave(false);
    if (reducedMotion()) {
      finish(r, sound, true);
      return;
    }
    setPhase("spin");
    setBurst(null);
    // 出る色へ向かって、ドレミ…と 1 つずつ進む（さいごが出る色）
    let t = 0;
    GAPS.forEach((g, k) => {
      t += g;
      const idx = k === GAPS.length - 1 ? i : (((i - (GAPS.length - 1 - k)) % 8) + 8) % 8;
      later(t, () => {
        setShown(idx);
        setTick((x) => x + 1);
        if (sound) playNote({ n: idx === WHITE ? 12 : SCALE[idx], kind: "chip", v: 0.22 });
      });
    });
    later(t + 160, () => finish(r, sound, false));
  };

  /** 出た色を持って、白紙のキャンバスへ（白は、何色にでもなれる「にじいろ」で） */
  const paintWith = (i: number) => {
    primeAudio();
    // v0.45.0：キャンバスの章が組み立ってから知らせる（あとから組み立てるので。組み立ててあれば、すぐ）
    void openSection("hs-paint").then(() => window.dispatchEvent(new CustomEvent(PAINT_COLOR_EVENT, { detail: i === WHITE ? -1 : i })));
    goTo("hs-paint-h");
  };

  const spinning = phase === "spin";
  const show = phase === "idle" ? -1 : shown;
  const col = colorOf(show);

  return (
    <section className="hm-sec hs-mk" aria-labelledby="hs-mk-h">
      <div className="hm-wrap">
        <h2 id="hs-mk-h" className="hm-h2 px-title">
          夢中
          <wbr />
          いろみくじ
        </h2>
        <p className="hm-lead">
          <span className="keep">今日のあなたの色は？</span>{" "}
          <span className="keep">引くたびに、</span>
          <span className="keep">ちがう色が出るかも。</span>
        </p>
        <div className="hs-mk-box">
          <div className={`hs-mk-card is-${phase}${show === WHITE ? " is-white" : ""}`} style={{ "--c": col } as CSSProperties}>
            <div className="hs-mk-stage" aria-hidden="true">
              <span key={tick} className={spinning ? "hs-mk-band is-hop" : phase === "done" ? "hs-mk-band is-land" : "hs-mk-band is-idle"}>
                <Sprite name="bandana" size={140} style={{ color: col }} />
                {show < 0 && <b className="hs-mk-q">？</b>}
              </span>
              {burst && (
                <span key={burst.k} className="hs-mk-burst">
                  {burst.bits.map((b, k) => (
                    <i key={k} style={{ "--dx": `${b.dx}px`, "--dy": `${b.dy}px`, "--r": `${b.r}deg`, "--c": b.c, width: b.s, height: b.s, animationDelay: `${b.d}ms` } as CSSProperties} />
                  ))}
                </span>
              )}
            </div>
            <div className="hs-mk-body">
              {spinning ? (
                <>
                  <p className="hs-mk-kicker">今日のあなたの色は…</p>
                  <p className="hs-mk-name hs-mk-name--spin" aria-hidden="true">
                    {nameOf(shown)}
                  </p>
                </>
              ) : res ? (
                <>
                  <p className="hs-mk-kicker">
                    今日のあなたの色
                    {res.fresh && <span className="hs-mk-new">はじめて出た色！</span>}
                    {res.i === WHITE && <span className="hs-mk-new hs-mk-new--white">ひみつの色！</span>}
                  </p>
                  <p className="hs-mk-name">
                    <span className="keep">{nameOf(res.i)}</span>
                    <span className="hs-mk-sep">・</span>
                    <span className="keep">{noteOf(res.i)}</span>
                  </p>
                  <p className="hs-mk-msg">{res.msg}</p>
                  <p className="hs-mk-lucky">
                    <span className="hs-mk-lucky-k">ラッキーな小物</span>
                    <span className="hs-mk-lucky-v">
                      <Sprite name={LUCKY[res.item].sprite} size={40} />
                      <b>{LUCKY[res.item].name}</b>
                    </span>
                  </p>
                  <button type="button" className="hs-mk-paint" onClick={() => paintWith(res.i)}>
                    <Sprite name="paint" size={30} />
                    <span>
                      <span className="keep">{res.i === WHITE ? "にじいろで、" : "この色で、"}</span>
                      <span className="keep">キャンバスに描く</span>
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <p className="hs-mk-kicker">白いバンダナが、何色に染まるかな？</p>
                  <p className="hs-mk-msg">
                    <span className="keep">押すと、8 色の中から、</span>
                    <span className="keep">今日のあなたの色が出ます。</span>
                  </p>
                </>
              )}
              <div className="hs-mk-bar">
                <button type="button" className="hm-btn hm-btn--main hs-mk-go" onClick={draw} aria-disabled={spinning}>
                  {spinning ? "引いています…" : res ? "もう一度引く" : "みくじを引く"}
                </button>
              </div>
            </div>
          </div>

          <div className={n === 8 ? "hs-mk-col is-all" : "hs-mk-col"}>
            <p className="hs-mk-col-t">
              出た色：<b>{n}</b> / 8
            </p>
            <ul className={wave ? "hs-mk-dots is-wave" : "hs-mk-dots"}>
              {DYES.map((c, i) => (
                <li key={c} className={got[i] ? "is-got" : undefined} style={{ "--i": i } as CSSProperties}>
                  <Sprite name="bandana" size={36} style={{ color: got[i] ? c : "#ffffff" }} />
                  <span className="sr-only">
                    {COLOR_NAMES[i]}：{got[i] ? "取得" : "未取得"}
                  </span>
                </li>
              ))}
            </ul>
            {n === 8 && <p className="hs-mk-all">8 色そろった！</p>}
          </div>
          <p className="sr-only" aria-live="polite">
            {said}
          </p>
        </div>
      </div>
    </section>
  );
}
