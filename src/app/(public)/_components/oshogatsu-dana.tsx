"use client";

/*
 * お正月の かざりだな（v0.54.0。2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）。表紙の すぐ下に 出る。うしろは、ふじさんと 初日の出の 絵の びょうぶ。
 * - したく（12/27〜30）・大みそか：びょうぶも、5 つの かざりも 白い 紙。おすと 1 つずつ 色が つき（じわっと ひろがる）、
 *   びょうぶの 絵にも お日さまから 色が ひろがる。5 つ ぜんぶで できあがり（紙ふぶき）。日ごとの きまりは ない（はじめて 来た 日に ぜんぶ ぬれる）
 * - お正月（1/1〜7）：はじめから ぜんぶ 色つき。おすと うごいて、それぞれの わけを おしえて くれる。ひつじは 数えると…
 * かざりの わけは、いろいろな 言いつたえの うち、どこでも 言われて いる ことだけ（神さまの 名前や、はっきり しない いわれは 書かない）
 */
import { useState, type CSSProperties } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import { etoOf } from "@/lib/oshogatsu";
import { FUJI, HAGO, HI, HITSUJI, KADO, KAGAMI, KASUMI, SHIME, TSURU, type Rows } from "./oshogatsu-art";
import { useNy } from "./oshogatsu-core";
import { Pix, Say, useFall } from "./oshogatsu-pix";
import { KAZARI, useNySave, type KazariId } from "./oshogatsu-store";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio } from "./secret-store";
import "../oshogatsu.css";

type Kazari = { name: string; art: Rows; say: readonly string[] };
const ITEMS: Record<Exclude<KazariId, "eto">, Kazari> = {
  kado: { name: "かどまつ", art: KADO, say: ["新しい 年の 神さまが", "来る ときの", "目じるしだよ。"] },
  shime: { name: "しめかざり", art: SHIME, say: ["古い 年を はらって、", "新しい 年を", "むかえる かざり。"] },
  kagami: { name: "かがみもち", art: KAGAMI, say: ["新しい 年の 神さまが", "いる 場所", "なんだって。"] },
  hago: { name: "はごいた", art: HAGO, say: ["はねつきの 板。", "カーン！と", "いい 音が するよ。"] },
};
const itemOf = (id: KazariId, year: number): Kazari => {
  if (id !== "eto") return ITEMS[id];
  const eto = etoOf(year);
  return { name: eto === "ひつじ" ? "ひつじ" : "だるま", art: eto === "ひつじ" ? HITSUJI : SPRITES.daruma, say: [`${year}\u00a0年は、`, `${eto}年だよ。`] };
};
/** ひつじを 数える（2 回めに おしてから） */
const COUNT = ["1\u00a0ぴき", "2\u00a0ひき", "3\u00a0びき", "4\u00a0ひき", "5\u00a0ひき", "6\u00a0ぴき", "7\u00a0ひき", "8\u00a0ぴき"] as const;
const FALL = ["#e2453c", "#ffffff", "#f7d03a", "#ee82b4"] as const;
/** いちばん 長い 文（高さを とって おく。おすたびに 下が うごかないように） */
const LONGEST = ["かどまつ：", ...ITEMS.kado.say] as const;

function ring(id: KazariId, step: number) {
  if (!getSaved().sound) return;
  const at = (n: number, kind: "box" | "bell" | "pluck" | "pop" | "chip", v: number, t = 0) => playNote({ n, kind, v }, undefined, undefined, t);
  if (id === "kado") [0, 7, 12].forEach((n, i) => at(n, "pluck", 0.45, i * 0.07));
  else if (id === "shime") [12, 16, 19].forEach((n, i) => at(n, "bell", 0.28, i * 0.09));
  else if (id === "kagami") {
    at(-8, "pop", 0.5);
    at(-3, "pop", 0.4, 0.14);
  } else if (id === "hago") {
    at(19, "box", 0.5);
    at(24, "chip", 0.2, 0.02);
  } else {
    at([0, 2, 4, 5, 7, 9, 11, 12][step % 8], "box", 0.5);
    at([0, 2, 4, 5, 7, 9, 11, 12][step % 8] - 1, "box", 0.25, 0.12);
  }
}

function Scene({ white = false }: { white?: boolean }) {
  return (
    <>
      <Pix rows={HI} white={white} className="nyx-hi" />
      <Pix rows={FUJI} white={white} className="nyx-fuji" />
      {[1, 2, 3, 4, 5].map((i) => (
        <Pix key={i} rows={KASUMI} white={white} className={`nyx-ka nyx-ka--${i}`} />
      ))}
      <span className="nyx-nami" />
    </>
  );
}

export function NyDana() {
  const { phase, year, preview } = useNy();
  const [save, setSave] = useNySave(year, preview !== null);
  const open = phase === "shogatsu";
  const n = open ? KAZARI.length : save.kazari.length;
  const full = n === KAZARI.length;
  const [acts, setActs] = useState<Partial<Record<KazariId, number>>>({});
  const [last, setLast] = useState<KazariId | "">("");
  /** ひつじを 何びき 数えたか（0 は 数えて いない） */
  const [sheep, setSheep] = useState(0);
  const [justDone, setJustDone] = useState(false);
  const [fall, drop] = useFall(FALL);

  const press = (id: KazariId) => {
    primeAudio();
    setActs((a) => ({ ...a, [id]: (a[id] ?? 0) + 1 }));
    setLast(id);
    const before = save.kazari;
    const first = !open && !before.includes(id);
    // ひつじ：はじめは えとの はなし。つづけて おすと 1 ぴきずつ 数える（8 ぴきの つぎは、また はじめから）
    const step = id !== "eto" || first || last !== "eto" ? 0 : (sheep + 1) % (COUNT.length + 1);
    setSheep(step);
    ring(id, first ? before.length : step);
    if (!first) {
      setJustDone(false);
      return;
    }
    setSave((s) => (s.kazari.includes(id) ? s : { ...s, kazari: KAZARI.filter((k) => k === id || s.kazari.includes(k)) }));
    const done = before.length + 1 >= KAZARI.length;
    setJustDone(done);
    if (!done) return;
    if (getSaved().sound) [0, 4, 7, 12, 16, 19].forEach((x, i) => playNote({ n: x, kind: "bell", v: 0.4 }, undefined, undefined, 0.35 + i * 0.09));
    drop();
  };

  const counting = last === "eto" && sheep > 0 && etoOf(year) === "ひつじ";
  const item = last ? itemOf(last, year) : null;
  let say: readonly string[];
  if (justDone) say = ["かざりつけ、できあがり！", "お正月の じゅんびは、", "ばっちり。"];
  else if (counting) say = sheep >= COUNT.length ? [`ひつじが ${COUNT[COUNT.length - 1]}…`, "ふわあ。", "ねむく なって きた。"] : [`ひつじが ${COUNT[sheep - 1]}。`];
  else if (item) say = [`${item.name}：`, ...item.say];
  else if (open) say = ["かざりを おすと、", "おはなしして くれるよ。"];
  else if (full) say = ["かざりつけ、できあがり！", "お正月が たのしみだね。"];
  else say = ["白い かざりを おすと、", "色が つくよ。"];

  return (
    <div className={`nyx-dana is-${phase}${full ? " is-full" : ""}`} style={{ "--p": n / KAZARI.length } as CSSProperties}>
      <div className="nyx-stage">
        <div className="nyx-scene" aria-hidden="true">
          {!open && (
            <div className="nyx-scene-w">
              <Scene white />
            </div>
          )}
          <div className="nyx-scene-c">
            <Scene />
          </div>
          {full && (
            <>
              <span className="nyx-tsuru nyx-tsuru--1">
                <Pix rows={TSURU} />
              </span>
              <span className="nyx-tsuru nyx-tsuru--2">
                <Pix rows={TSURU} />
              </span>
            </>
          )}
        </div>
        <div className="nyx-row" role="group" aria-label="お正月の かざり">
          <span className="nyx-side" aria-hidden="true">
            <Pix rows={KADO} white={!full} />
          </span>
          {KAZARI.map((id) => {
            const x = itemOf(id, year);
            const on = open || save.kazari.includes(id);
            const k = acts[id] ?? 0;
            const sleepy = id === "eto" && counting && sheep >= COUNT.length;
            return (
              <button
                key={id}
                type="button"
                className={on ? "nyx-item is-on" : "nyx-item"}
                data-id={id}
                style={{ "--w": x.art[0].length } as CSSProperties}
                aria-label={on ? x.name : `${x.name}（白い 紙。おすと 色が つく）`}
                onClick={() => press(id)}
              >
                <span className={k ? `nyx-item-in act-${id}${k % 2}` : "nyx-item-in"}>
                  {!open && <Pix rows={x.art} white />}
                  <Pix rows={x.art} className="nyx-col" />
                </span>
                {sleepy && (
                  <span className="nyx-zz" aria-hidden="true">
                    <i>z</i>
                    <i>z</i>
                    <i>z</i>
                  </span>
                )}
              </button>
            );
          })}
          <span className="nyx-side" aria-hidden="true">
            <Pix rows={KADO} white={!full} />
          </span>
        </div>
      </div>
      <div className="nyx-shelf" aria-hidden="true" />
      <div className="nyx-cloth">
        <p className="nyx-say" role="status">
          <Say parts={say} />
        </p>
        <p className="nyx-say is-ghost" aria-hidden="true">
          <Say parts={LONGEST} />
        </p>
      </div>
      {fall}
    </div>
  );
}
