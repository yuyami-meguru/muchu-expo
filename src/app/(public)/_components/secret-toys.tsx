"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { playNote } from "./secret-sound";
import { emit, getSaved, on, primeAudio, track, unlock, update } from "./secret-store";

/*
 * ひみつのホームの表紙の小物（トロフィー・ギター・王冠・ボール・音符・スケボー）と「ひみつのホーム」の札を、押して遊べるように。
 * 2026-11-30 ユーザー「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」
 * - 小物は押すと動いて、音が鳴る（音は［音を出す］がオンのとき）。見えている小物をぜんぶ押すと、ひみつ「小物あそび」
 * - 札を続けて 5 回押すと、ひみつ「ひみつのひみつ」（小物がいっせいに動く）
 * 置き場所は、前と同じ（home.css の .sp-*。スマホでは数を減らす）
 */

type Toy = { id: string; sprite: SpriteName; size: number; cls: string; label: string };
const TOYS: Toy[] = [
  { id: "trophy", sprite: "trophy", size: 110, cls: "sp-controller", label: "トロフィー（押すと光る）" },
  { id: "guitar", sprite: "guitar", size: 150, cls: "sp-guitar", label: "ギター（押すと鳴る）" },
  { id: "crown", sprite: "crown", size: 64, cls: "sp-cube", label: "王冠（押すと回る）" },
  { id: "ball", sprite: "ball", size: 110, cls: "sp-ball", label: "ボール（押すとはねる）" },
  { id: "note", sprite: "note", size: 40, cls: "sp-note", label: "音符（押すと歌う）" },
  { id: "skate", sprite: "skate", size: 150, cls: "sp-skate", label: "スケボー（押すと走る）" },
];

let noteStep = 0;

function sound(id: string) {
  if (!getSaved().sound) return;
  switch (id) {
    case "trophy": // ファンファーレ
      [0, 4, 7, 12].forEach((n, i) => playNote({ n, kind: "box", v: 0.5 }, undefined, undefined, i * 0.1));
      break;
    case "guitar": // ジャラーン（ドミソをかき鳴らす）
      [-12, -5, 0, 4, 7].forEach((n, i) => playNote({ n, kind: "pluck", v: 0.5 }, undefined, undefined, i * 0.03));
      break;
    case "crown":
      playNote({ n: 24, kind: "bell", v: 0.4 });
      break;
    case "ball":
      playNote({ n: -5, kind: "pop", v: 0.6 });
      playNote({ n: -5, kind: "pop", v: 0.35 }, undefined, undefined, 0.42);
      break;
    case "note": // 押すたびに、ドレミ…と 1 つずつ上がる
      playNote({ n: SCALE[noteStep++ % 8], kind: "box", v: 0.55 });
      break;
    case "skate":
      playNote({ kind: "swish", v: 0.7 });
      break;
  }
}

export function SecretToys() {
  const [acts, setActs] = useState<Record<string, number>>({});
  const box = useRef<HTMLDivElement>(null);

  // 押すたびに、動きを始めからにする（中の span を作り直す）
  const bump = useCallback((id: string) => setActs((a) => ({ ...a, [id]: (a[id] ?? 0) + 1 })), []);

  const act = (id: string) => {
    bump(id);
    primeAudio();
    sound(id);
    update((s) => (s.toys.includes(id) ? s : { ...s, toys: [...s.toys, id] }));
    track("toys");
    // 見えている小物（スマホでは 4 つ）を、ぜんぶ押したら
    const shown = [...(box.current?.querySelectorAll<HTMLElement>("[data-toy]") ?? [])].filter((b) => getComputedStyle(b).display !== "none").map((b) => b.dataset.toy);
    const done = getSaved().toys;
    if (shown.length > 0 && shown.every((t) => t && done.includes(t))) unlock("toys");
  };

  // ひみつのことば（v0.33.0）：パソコンのキーボードで「muchu」と打つと、題字が虹色に光る
  useEffect(() => {
    let typed = "";
    let off = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
      typed = (typed + e.key.toLowerCase()).slice(-5);
      if (typed !== "muchu") return;
      typed = "";
      unlock("typing");
      const title = document.querySelector(".hs-title");
      title?.classList.remove("is-rainbow");
      // 付け直して、動きを始めからにする
      void (title as HTMLElement | null)?.offsetWidth;
      title?.classList.add("is-rainbow");
      clearTimeout(off);
      off = window.setTimeout(() => title?.classList.remove("is-rainbow"), 3200);
      TOYS.forEach((x, i) => window.setTimeout(() => bump(x.id), i * 90));
      if (getSaved().sound) [0, 4, 7, 12, 16].forEach((n, i) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, i * 0.09));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(off);
    };
  }, [bump]);

  // 札を 5 回押したとき：小物がいっせいに動く
  useEffect(
    () =>
      on((e) => {
        if (e.type === "found" && e.id === "badge") TOYS.forEach((t, i) => window.setTimeout(() => bump(t.id), i * 90));
      }),
    [bump],
  );

  return (
    <div className="hm-sprites hs-toys" ref={box}>
      {TOYS.map((t) => (
        <button key={t.id} type="button" data-toy={t.id} className={`sp ${t.cls} hs-toy`} aria-label={t.label} onClick={() => act(t.id)}>
          <span key={acts[t.id] ?? 0} className={acts[t.id] ? `hs-toy-in act-${t.id}` : "hs-toy-in"}>
            <Sprite name={t.sprite} size={t.size} />
          </span>
        </button>
      ))}
    </div>
  );
}

/** 「ひみつのホーム」の札。続けて 5 回押すと、ひみつ */
export function SecretBadge() {
  const [n, setN] = useState(0);
  const last = useRef(0);
  const [party, setParty] = useState(0);

  const press = (e: { timeStamp: number }) => {
    primeAudio();
    // 続けて押した（2 秒以内）ときだけ数える
    const now = e.timeStamp;
    const k = now - last.current < 2000 ? n + 1 : 1;
    last.current = now;
    setN(k);
    if (getSaved().sound) playNote({ n: SCALE[Math.min(7, k - 1)] + 12, kind: "chip", v: 0.4 });
    if (k >= 5) {
      setN(0);
      setParty((p) => p + 1);
      // はじめてはノートの知らせ、2 回目からは、あいさつ（小物がいっせいに動くのは SecretToys）
      if (getSaved().found.badge) {
        emit({ type: "found", id: "badge" });
        emit({ type: "toast", title: "ひみつのホームへ、ようこそ！", sub: "小物を押してみてね" });
      } else unlock("badge");
    }
  };

  return (
    <button type="button" className={party ? `hs-badge hs-badge-btn is-party${party % 2}` : "hs-badge hs-badge-btn"} onClick={press}>
      <Sprite name="sparkle" size={20} />
      ひみつのホーム
      {n > 0 && n < 5 && (
        <span className="hs-badge-n" aria-hidden="true">
          {"・".repeat(n)}
        </span>
      )}
    </button>
  );
}
