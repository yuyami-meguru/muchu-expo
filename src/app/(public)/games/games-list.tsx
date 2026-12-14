"use client";

/*
 * ゲームの 一覧（v0.52.0。games/page.tsx）。遊び場の メニュー（secret-menu.tsx）と 同じ 中身（secret-menu-data.ts）を、
 * なかまごとの まとまりで 大きく 並べる。それぞれ 絵・名前・その 章の 説明の はじめの 1 文（secret-later-data.ts）。
 * 札：NEW（いちばん 新しい 回の 遊び）・おねがい（きょうの おねがいで、かなえて いない もの）・ひみつの ノートの 見つけた 数。
 * いちばん上に「いちばん 新しい 遊び」（NEW の 札の うち、いちばん 新しい 回の もの）。［まよったら おまかせ］は、いま 見えている 中から 1 つ
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { useDay } from "../_components/secret-day";
import { SECRET_TOTAL } from "../_components/secret-found";
import { LATER } from "../_components/secret-later-data";
import { ADVENT_ITEM, CATS, ITEMS, NEW_UNTIL, isFresh, type Cat, type Item } from "../_components/secret-menu-data";
import { foundCount, missionsOf, useSaved } from "../_components/secret-store";

/** 組み立てる 章で ない 5 つの 説明（ほかは、その 章の 説明＝secret-later-data.ts の lead） */
const OWN_LEAD: Record<string, readonly string[]> = {
  "hs-ad": ["12\u00a0月 25\u00a0日まで、", "毎日 1\u00a0つずつ 開く まど。"],
  "hs-th": ["このページを 開いたときの 演出を、", "何回でも 見られるよ。"],
  "hs-card": ["ことばと 演出を えらんで、", "リンクで 送れるよ。"],
  "hs-band": ["白い バンダナを 押して、", "色と 音を たのしもう。"],
  "hs-nb": ["見つけた ひみつと、", "さがす ヒントが のって いるよ。"],
};
const LEADS = LATER as Record<string, { lead: readonly string[] } | undefined>;

/** 説明の はじめの 1 文（。！？で おわる まとまりまで） */
function leadOf(href: string): readonly string[] {
  const id = href.slice(1).replace(/-h$/, "");
  const all = LEADS[id]?.lead ?? OWN_LEAD[id] ?? [];
  const out: string[] = [];
  for (const p of all) {
    out.push(p.trim());
    if (/[。！？]$/.test(p.trim())) break;
  }
  return out;
}
const freshUntil = (x: Item) => (x.fresh === true ? NEW_UNTIL : (x.fresh ?? ""));

export function GamesList({ advent, serverDay }: { advent: boolean; serverDay: string }) {
  const items = advent ? [ADVENT_ITEM, ...ITEMS] : ITEMS;
  const [cat, setCat] = useState<Cat | "all">("all");
  const router = useRouter();
  const saved = useSaved();
  // その 端末の 日づけ（サーバーで 描くときと、読みこんだ すぐは、日本時間の きょう。NEW の 札が あとから 出て ずれないように）
  const myDay = useDay();
  const day = myDay || serverDay;
  // きょうの おねがいで、かなえて いない ものの 行き先（記録は この 端末に あるので、読みこんでから）
  const asks = new Set<string>();
  if (myDay) {
    const m = saved.mission.day === myDay ? saved.mission : null;
    for (const d of missionsOf(myDay)) if ((m?.prog[d.kind] ?? 0) < d.need) asks.add(d.href);
  }
  const found = myDay ? foundCount(saved) : 0;
  const fresh = items.filter((x) => isFresh(x, day));
  const newest = fresh.reduce((a, x) => (freshUntil(x) > a ? freshUntil(x) : a), "");
  const latest = fresh.filter((x) => freshUntil(x) === newest);
  // NEW の 札は、いちばん 新しい 回の ものだけ（前の 回の ものまで 出すと、半分 いじょうに 札が ついて 目に うるさいので。ひみつのホームの メニューは そのまま）
  const newHrefs = new Set(latest.map((x) => x.href));
  const groups = CATS.filter((c) => c.id !== "all" && (cat === "all" || cat === c.id)).map((c) => ({ ...c, list: items.filter((x) => x.cat === c.id) }));
  const shown = cat === "all" ? items : items.filter((x) => x.cat === cat);
  const omakase = () => {
    const x = shown[Math.floor(Math.random() * shown.length)];
    if (x) router.push(`/${x.href}`);
  };

  const card = (x: Item, key: string) => (
    <li key={key}>
      <Link href={`/${x.href}`} prefetch={false} className="gm-card" style={{ "--c": x.color } as CSSProperties}>
        <span className="gm-ico" aria-hidden="true">
          <Sprite name={x.sprite} size={40} style={x.sprite === "bandana" ? { color: x.color } : undefined} />
        </span>
        <span className="gm-txt">
          <span className="gm-name">
            {x.label.map((w) => (
              <span key={w} className="keep">
                {w}
              </span>
            ))}
          </span>
          <span className="gm-desc">
            {leadOf(x.href).map((p, i) => (
              <span key={i} className="keep">
                {p}
              </span>
            ))}
          </span>
        </span>
        <span className="gm-tags">
          {newHrefs.has(x.href) && <small className="gm-new">NEW</small>}
          {asks.has(x.href) && <small className="gm-ask">おねがい</small>}
          {x.href === "#hs-nb-h" && found > 0 && <small className="gm-count">{`${found} / ${SECRET_TOTAL}`}</small>}
        </span>
      </Link>
    </li>
  );

  return (
    <>
      <div className="gm-bar">
        <div className="gm-cats" role="group" aria-label="なかまで しぼる">
          {CATS.map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
        <button type="button" className="gm-dice" onClick={omakase}>
          <Sprite name="dice" size={26} />
          <span>
            <span className="keep">まよったら</span> <span className="keep">おまかせ</span>
          </span>
        </button>
      </div>
      {cat === "all" && latest.length > 0 && (
        <section className="gm-sec gm-sec--new" aria-labelledby="gm-new-h">
          <h2 id="gm-new-h" className="gm-h2">
            いちばん 新しい 遊び
          </h2>
          <ul className="gm-list">{latest.map((x) => card(x, `new${x.href}`))}</ul>
        </section>
      )}
      {groups.map((g) => (
        <section key={g.id} className="gm-sec" aria-labelledby={`gm-${g.id}-h`}>
          <h2 id={`gm-${g.id}-h`} className="gm-h2">
            {g.name}
            <small>{`${g.list.length} こ`}</small>
          </h2>
          <ul className="gm-list">{g.list.map((x) => card(x, x.href))}</ul>
        </section>
      ))}
    </>
  );
}
