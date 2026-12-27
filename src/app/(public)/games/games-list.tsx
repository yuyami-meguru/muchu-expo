"use client";

/*
 * ゲームの 一覧（v0.52.0。games/page.tsx）。遊び場の メニュー（secret-menu.tsx）と 同じ 中身（secret-menu-data.ts）を、
 * なかまごとの まとまりで 大きく 並べる。それぞれ 絵・名前・その 章の 説明の はじめの 1 文（secret-later-data.ts）。
 * 札：NEW（いちばん 新しい 回の 遊び）・おねがい（きょうの おねがいで、かなえて いない もの）・ひみつの ノートの 見つけた 数。
 * いちばん上に「いちばん 新しい 遊び」（NEW の 札の うち、いちばん 新しい 回の もの）。［まよったら おまかせ］は、いま 見えている 中から 1 つ
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」。遊びが 76 こに なったので）：カードの 右の ☆ で「おきにいり」。その 上の 帯に、おきにいりと
 * 「さいきん」（行った・遊んだ もの 6 つまで）が 小さく 横に ならぶ（games-memo.ts。この 端末だけ）。帯の 高さは いつも 同じ（あとから 出ても、下が ずれない）。
 * その 遊びの ひみつを 見つけて いたら、絵の 角に トロフィー（なかまの 見出しにも 数）。ひみつの ない 遊び（12 月の まど・ひみつのノート）には つかない
 * v0.54.0（お正月モード）：12/27〜1/7 は、おきにいりの 下に「お正月の あそび」の 帯（きょうの したく・きょうの あそびが はじめ＝oshogatsu.ts）
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState, type CSSProperties } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { NY_GAMES, NY_TODAY, nyPhaseOf } from "@/lib/oshogatsu";
import { useDay } from "../_components/secret-day";
import { gameId, toggleFav, touchGame, useGames } from "../_components/games-memo";
import { SECRET_TOTAL, type SecretId } from "../_components/secret-found";
import { LATER } from "../_components/secret-later-data";
import { ADVENT_ITEM, CATS, ITEMS, NEW_UNTIL, isFresh, type Cat, type Item } from "../_components/secret-menu-data";
import { foundCount, missionsOf, useSaved } from "../_components/secret-store";
import { trophyOf } from "../_components/secret-where";
import { Niramekko } from "./niramekko";

/** 組み立てる 章で ない 5 つの 説明（ほかは、その 章の 説明＝secret-later-data.ts の lead） */
const OWN_LEAD: Record<string, readonly string[]> = {
  "hs-ad": ["12\u00a0月 25\u00a0日まで、", "毎日 1\u00a0つずつ 開く まど。"],
  "hs-th": ["このページを 開いたときの 演出を、", "何回でも 見られるよ。"],
  "hs-card": ["ことばと 演出を えらんで、", "リンクで 送れるよ。"],
  "hs-band": ["白い バンダナを 押して、", "色と 音を たのしもう。"],
  "hs-nb": ["見つけた ひみつと、", "さがす ヒントが のって いるよ。"],
};
const LEADS = LATER as Record<string, { lead: readonly string[] } | undefined>;

const LEAD_MIN = 8;
/** 説明の はじめの 1 文（。！？で おわる まとまりまで。「しーっ！」のように LEAD_MIN 字より みじかい ときは、つぎの 文も） */
function leadOf(href: string): readonly string[] {
  const id = href.slice(1).replace(/-h$/, "");
  const all = LEADS[id]?.lead ?? OWN_LEAD[id] ?? [];
  const out: string[] = [];
  for (const p of all) {
    out.push(p);
    if (/[。！？]$/.test(p.trim()) && out.join("").length >= LEAD_MIN) break;
  }
  return out;
}
/** 1 かたまりを ことばごとに 分ける（間の 空白と「 の 前でだけ 折れる。数字と つぎの ことばは 離さない）。あけて いない 説明は 1 つの まま＝ブラウザの 文節わけ */
const wordsOf = (p: string) =>
  p
    .replace(/(\d) /g, "$1\u00a0")
    .split(/( )|(?=「)/)
    .filter(Boolean);
const freshUntil = (x: Item) => (x.fresh === true ? NEW_UNTIL : (x.fresh ?? ""));
/** 帯に 出す「さいきん」の 数（ひみつのノートは 遊びでは ないので 出さない） */
const LAST_SHOWN = 6;
const randInt = (n: number) => Math.floor(Math.random() * n);
const iconStyle = (x: Item): CSSProperties | undefined => (x.sprite === "bandana" ? { color: x.color } : undefined);
const nameOf = (x: Item) => x.label.join("");

const TROPHY = new Map<string, SecretId | undefined>([ADVENT_ITEM, ...ITEMS].map((x) => [x.href, trophyOf(x.href)]));

/** ★（押していない ときは ふちだけ） */
function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true" className={on ? "is-on" : undefined}>
      <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" strokeLinejoin="round" />
    </svg>
  );
}

export function GamesList({ advent, serverDay, nyOff }: { advent: boolean; serverDay: string; nyOff: boolean }) {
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
  // v0.53.0：おきにいり と さいきん（読みこんで すぐは null＝帯の 中は 空のまま）
  const memo = useGames();
  const byId = new Map(items.map((x) => [gameId(x.href), x]));
  const pickItems = (list: readonly string[]) => list.map((id) => byId.get(id)).filter((x): x is Item => !!x);
  const favs = memo ? pickItems(memo.fav) : [];
  const lasts = memo ? pickItems(memo.last.filter((id) => id !== "hs-nb" && !memo.fav.includes(id))).slice(0, LAST_SHOWN) : [];
  // v0.54.0：お正月の あそび（12/27〜1/7。きょうの ものを はじめに。鏡びらきの 日は 出さない）
  const nyPhase = nyPhaseOf(day);
  const nyToday = NY_TODAY[day.slice(5)]?.id ?? "";
  const nyGames = nyOff || nyPhase === "none" || nyPhase === "kagami" ? [] : pickItems([nyToday, ...NY_GAMES.filter((id) => id !== nyToday)]);
  // v0.53.0：おまかせは、さいきん 遊んだ ものと ひみつのノートを さける（のこりが なければ、いま 見えている ぜんぶから）
  const omakase = () => {
    const left = shown.filter((x) => x.href !== "#hs-nb-h" && !memo?.last.includes(gameId(x.href)));
    const from = left.length ? left : shown;
    const x = from[randInt(from.length)];
    if (!x) return;
    touchGame(x.href);
    router.push(`/${x.href}`);
  };
  /** その 遊びの ひみつを 見つけたか（記録は この 端末に あるので、読みこんでから） */
  const cup = (x: Item) => {
    const id = TROPHY.get(x.href);
    return !!myDay && !!id && !!saved.found[id];
  };
  const [poppedId, setPopped] = useState("");
  const star = (x: Item) => setPopped(toggleFav(x.href) ? gameId(x.href) : "");

  const chip = (x: Item, tag: "★" | "さいきん" | "きょう" | null) => (
    <li key={x.href}>
      <Link href={`/${x.href}`} prefetch={false} className="gm-chip" style={{ "--c": x.color } as CSSProperties} onClick={() => touchGame(x.href)}>
        <Sprite name={x.sprite} size={36} style={iconStyle(x)} />
        <span className="gm-chip-n">
          {x.label.map((w) => (
            <span key={w} className="keep">
              {w}
            </span>
          ))}
        </span>
        {tag && <small className={tag === "★" ? "gm-chip-t is-fav" : tag === "きょう" ? "gm-chip-t is-today" : "gm-chip-t"}>{tag}</small>}
      </Link>
    </li>
  );

  const card = (x: Item, key: string) => {
    const on = !!memo?.fav.includes(gameId(x.href));
    return (
      <li key={key}>
        <Link href={`/${x.href}`} prefetch={false} className="gm-card" style={{ "--c": x.color } as CSSProperties} onClick={() => touchGame(x.href)}>
          <span className="gm-ico" aria-hidden="true">
            <Sprite name={x.sprite} size={40} style={iconStyle(x)} />
            {cup(x) && <Sprite name="trophy" size={22} className="gm-cup" />}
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
                <Fragment key={i}>
                  {i > 0 && p.startsWith(" ") && " "}
                  <span className="keep">
                    {wordsOf(p.trim()).map((w, j) =>
                      w === " " ? (
                        " "
                      ) : (
                        <span key={j} className="keep">
                          {w}
                        </span>
                      ),
                    )}
                  </span>
                </Fragment>
              ))}
            </span>
          </span>
          <span className="gm-tags">
            {newHrefs.has(x.href) && <small className="gm-new">NEW</small>}
            {asks.has(x.href) && <small className="gm-ask">おねがい</small>}
            {x.href === "#hs-nb-h" && found > 0 && <small className="gm-count">{`${found} / ${SECRET_TOTAL}`}</small>}
          </span>
        </Link>
        <button type="button" className={poppedId === gameId(x.href) ? "gm-star is-pop" : "gm-star"} aria-pressed={on} aria-label={`「${nameOf(x)}」を おきにいりに する`} onClick={() => star(x)}>
          <Star on={on} />
        </button>
      </li>
    );
  };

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
      {cat === "all" && (
        <section className="gm-mine" aria-labelledby="gm-mine-h">
          <h2 id="gm-mine-h" className="gm-mine-t">
            おきにいりと さいきん
          </h2>
          <div className="gm-mine-box">
            {memo &&
              (favs.length + lasts.length > 0 ? (
                <ul className="gm-mine-list">
                  {favs.map((x) => chip(x, "★"))}
                  {lasts.map((x) => chip(x, "さいきん"))}
                </ul>
              ) : (
                <p className="gm-mine-none">
                  <span>
                    <span className="keep">すきな 遊びの ☆ を おすと、</span> <span className="keep">ここに ならぶよ。</span>
                  </span>
                </p>
              ))}
          </div>
        </section>
      )}
      {cat === "all" && nyGames.length > 0 && (
        <section className="gm-mine gm-ny" aria-labelledby="gm-ny-h">
          <h2 id="gm-ny-h" className="gm-mine-t">
            お正月の あそび
          </h2>
          <div className="gm-mine-box">
            <ul className="gm-mine-list">{nyGames.map((x, i) => chip(x, i === 0 ? "きょう" : null))}</ul>
          </div>
        </section>
      )}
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
            {g.list.some(cup) && (
              <small className="gm-cups">
                <Sprite name="trophy" size={18} />
                <span className="sr-only">ひみつを 見つけた 遊び </span>
                {g.list.filter(cup).length}
              </small>
            )}
          </h2>
          <ul className="gm-list">{g.list.map((x) => card(x, x.href))}</ul>
        </section>
      ))}
      {/* v0.53.0：いちばん 下の しろ（かくれたしかけ「にらめっこ」） */}
      <Niramekko />
    </>
  );
}
