"use client";

/*
 * お正月モードの 札（v0.54.0。2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）。表紙と メニューの あいだに 1 まい。
 * - したく（12/27〜30）：日めくりと「あと N 日」・きょうの したく（日ごとに ちがう 遊び）
 * - 大みそか：じょやの かね・2026 年の ふりかえり（その 端末の 記録から）
 * - お正月（1/1〜7）：まいにちの おとしだま（3 つの ふくろから 1 つ。1 日 1 回）・きょうの あそび・お正月の あそび 14 こ
 * - 鏡びらき（1/11）：こづちで かがみもちを ひらいて、おしるこに
 * もらった 印は oshogatsu-store.ts。見本の あいだは コインも 記録も ふえない。来なかった 日が あっても、なにも へらない（せかさない）
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { NY_DAYS, NY_GAMES, NY_TODAY, daysToNy, dowOf } from "@/lib/oshogatsu";
import { touchGame } from "./games-memo";
import { patternOf, isPatternId } from "./opening/meta";
import { HIBI, KAGAMI, KIZUCHI, POCHI_R, POCHI_R2, POCHI_W, POCHI_W2, POCHI_Y, POCHI_Y2, SHIRUKO } from "./oshogatsu-art";
import { useNy } from "./oshogatsu-core";
import { Pix, Say, pickInt, useFall } from "./oshogatsu-pix";
import { KAZARI, useNySave, type Toshi } from "./oshogatsu-store";
import { useDay } from "./secret-day";
import { SECRET_TOTAL } from "./secret-found";
import { jumpTo } from "./secret-menu";
import { ITEMS } from "./secret-menu-data";
import { playNote } from "./secret-sound";
import { addCoins, foundCount, getSaved, primeAudio, useSaved } from "./secret-store";
import "../oshogatsu.css";

const BY_ID = new Map(ITEMS.map((x) => [x.href.slice(1, -2), x]));
const chime = (list: readonly number[], gap = 0.09, v = 0.4) => {
  if (getSaved().sound) list.forEach((n, i) => playNote({ n, kind: "bell", v }, undefined, undefined, i * gap));
};
const FALL = ["#e2453c", "#ffffff", "#f7d03a"] as const;

/** きょうの したく・きょうの あそび（大きな 1 つ） */
function Go({ id, why }: { id: string; why: readonly string[] }) {
  const x = BY_ID.get(id);
  if (!x) return null;
  return (
    <a
      href={x.href}
      className="nyx-go"
      style={{ "--c": x.color } as CSSProperties}
      onClick={(e) => {
        touchGame(x.href);
        jumpTo(e, x.href);
      }}
    >
      <span className="nyx-go-i">
        <Sprite name={x.sprite} size={44} />
      </span>
      <span className="nyx-go-t">
        <b>
          <Say parts={x.label} />
        </b>
        <small>
          <Say parts={why} />
        </small>
      </span>
      <svg viewBox="0 0 12 20" width={12} height={20} aria-hidden="true" className="nyx-go-a">
        <path d="M2 2l8 8-8 8" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}

/** 小さな 行き先（絵と 名前）。sub は 名前の 上の 小さな 字 */
function Tile({ id, sub, now = false }: { id: string; sub?: string; now?: boolean }) {
  const x = BY_ID.get(id);
  if (!x) return null;
  return (
    <li>
      <a
        href={x.href}
        className={now ? "nyx-tile is-now" : "nyx-tile"}
        style={{ "--c": x.color } as CSSProperties}
        aria-current={now ? "date" : undefined}
        onClick={(e) => {
          touchGame(x.href);
          jumpTo(e, x.href);
        }}
      >
        {sub && <small>{sub}</small>}
        <Sprite name={x.sprite} size={34} />
        <span>
          <Say parts={x.label} />
        </span>
      </a>
    </li>
  );
}

/** 日めくり */
function Himekuri({ day }: { day: string }) {
  const [, m, d] = day.split("-").map(Number);
  return (
    <div className="nyx-hime" aria-hidden="true">
      <small>{`${m} 月`}</small>
      <b>{d}</b>
      <small>{`${dowOf(day)}曜日`}</small>
    </div>
  );
}

/* ───── したく ───── */

const SHITAKU = ["12-27", "12-28", "12-29", "12-30", "12-31"] as const;

function Shitaku() {
  const { day, year, preview } = useNy();
  const [save] = useNySave(year, preview !== null);
  const today = NY_TODAY[day.slice(5)];
  const n = save.kazari.length;
  return (
    <div className="nyx-two">
      <div className="nyx-a">
        <div className="nyx-top">
          <Himekuri day={day} />
          <div>
            <h2 id="nyx-h" className="hm-h2 px-title nyx-h">
              <span className="keep">お正月まで</span> <span className="keep">{`あと ${daysToNy(day)}\u00a0日`}</span>
            </h2>
            <p className="nyx-prog">
              <span className="keep">かざりつけ</span>
              <span className="nyx-dots" aria-hidden="true">
                {KAZARI.map((k, i) => (
                  <i key={k} className={i < n ? "is-on" : undefined} />
                ))}
              </span>
              <span className="keep">{n === KAZARI.length ? "できあがり！" : `${n} / ${KAZARI.length}`}</span>
            </p>
          </div>
        </div>
        {today && (
          <>
            <h3 className="nyx-h3">きょうの したく</h3>
            <Go id={today.id} why={today.why} />
          </>
        )}
      </div>
      <div className="nyx-b">
        <h3 className="nyx-h3">お正月までの したく</h3>
        <ul className="nyx-tiles is-5">
          {SHITAKU.map((md) => (
            <Tile key={md} id={NY_TODAY[md].id} sub={`${Number(md.slice(3))}\u00a0日`} now={md === day.slice(5)} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ───── 大みそか ───── */

function Misoka() {
  const { day, year } = useNy();
  const today = NY_TODAY["12-31"];
  return (
    <div className="nyx-two">
      <div className="nyx-a">
        <div className="nyx-top">
          <Himekuri day={day} />
          <div>
            <h2 id="nyx-h" className="hm-h2 px-title nyx-h">
              <span className="keep">きょうは</span> <span className="keep">大みそか</span>
            </h2>
            <p className="nyx-lead">
              <Say parts={[`${year - 1}\u00a0年も、`, "あと すこし。"]} />
            </p>
          </div>
        </div>
        <h3 className="nyx-h3">きょうの あそび</h3>
        <Go id={today.id} why={today.why} />
      </div>
      <div className="nyx-b">
        <Furikaeri y={year - 1} />
      </div>
    </div>
  );
}

/** ことしの ふりかえり（ひみつのノートの 記録から。この 端末の ぶんだけ） */
function Furikaeri({ y }: { y: number }) {
  const saved = useSaved();
  // 記録は 端末に あるので、読みこんでから（それまでは「−」。場所は 先に とって ある）
  const ready = useDay() !== "";
  const seen = Object.entries(saved.seen).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0);
  const plays = seen.reduce((a, [, n]) => a + n, 0);
  const best = seen.reduce<[string, number] | null>((a, e) => (!a || e[1] > a[1] ? e : a), null);
  const found = foundCount(saved);
  const rows: { k: string; v: string; u: string }[] = [
    { k: "見つけた ひみつ", v: String(found), u: `/ ${SECRET_TOTAL}` },
    { k: "見た 演出", v: String(plays), u: "回" },
    { k: "遊びに 来た", v: String(saved.days.filter((d) => d.startsWith(`${y}-`)).length), u: "日" },
    { k: "夢中コイン", v: String(saved.coins), u: "まい" },
    { k: "みくじの 色", v: String(new Set(saved.mikuji).size), u: "/ 8" },
    { k: "おとした しずく", v: String(saved.drops), u: "つぶ" },
  ];
  let say: readonly string[] = ["ことしの さいごに 来て くれて、", "ありがとう。"];
  if (best && isPatternId(best[0]) && best[1] > 1) say = ["いちばん 見た 演出は", `「${patternOf(best[0]).name}」。`, "ことしも、ありがとう！"];
  else if (found > 0) say = ["いっぱい 遊んで くれて、", "ありがとう！"];
  return (
    <div className="nyx-furi">
      <h3 className="nyx-h3">{`${y} 年の ふりかえり`}</h3>
      <dl>
        {rows.map((r) => (
          <div key={r.k}>
            <dt>{r.k}</dt>
            <dd>
              <b>{ready ? r.v : "−"}</b>
              <small>{r.u}</small>
            </dd>
          </div>
        ))}
      </dl>
      <p className="nyx-shiro">
        <Sprite name="shiro" size={40} />
        <span>{ready && <Say parts={say} />}</span>
      </p>
    </div>
  );
}

/* ───── お正月 ───── */

const FUKURO = [
  { name: "うめ", shut: POCHI_R, open: POCHI_R2 },
  { name: "たけ", shut: POCHI_W, open: POCHI_W2 },
  { name: "まつ", shut: POCHI_Y, open: POCHI_Y2 },
] as const;
/** 日ごとの 中身（どの ふくろに 入るかは、えらんだ ときに まぜる） */
const NAKAMI: readonly (readonly [number, number, number])[] = [
  [30, 50, 100],
  [12, 22, 42],
  [13, 23, 33],
  [14, 24, 44],
  [15, 25, 55],
  [16, 26, 66],
  [17, 37, 77],
];
function mix(list: readonly [number, number, number]): [number, number, number] {
  const a: [number, number, number] = [list[0], list[1], list[2]];
  for (let i = 2; i > 0; i--) {
    const j = pickInt(i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

function Shogatsu() {
  const { day, year, preview } = useNy();
  const d = Number(day.slice(8));
  const [save, setSave] = useNySave(year, preview !== null);
  const got: Toshi | undefined = save.toshi[d];
  /** いま えらんだ ところ（あける 動きは このときだけ） */
  const [just, setJust] = useState(0);
  const [fall, drop] = useFall(FALL);
  const today = NY_TODAY[day.slice(5)];

  const choose = (i: number) => {
    if (got) return;
    primeAudio();
    const box = mix(NAKAMI[d - 1]);
    let won = 0;
    // 書く 直前に 読み直した 記録で もう もらって いたら（ほかの タブ）、ふやさない
    setSave((s) => {
      if (s.toshi[d]) return s;
      won = box[i];
      return { ...s, toshi: { ...s.toshi, [d]: [i, box[0], box[1], box[2]] } };
    });
    if (!won) return;
    setJust(d);
    if (!preview) addCoins(won);
    chime(won >= 50 ? [0, 4, 7, 12, 16, 19, 24] : [0, 4, 7, 12, 16]);
    drop();
  };

  return (
    <div className="nyx-two">
      <div className="nyx-a">
        <h2 id="nyx-h" className="hm-h2 px-title nyx-h is-center">
          <span className="keep">{`${NY_DAYS[d - 1]}の`}</span> <span className="keep">おとしだま</span>
        </h2>
        <div className={`nyx-pochis${got ? " is-done" : ""}${just === d ? " is-just" : ""}`} role="group" aria-label="おとしだまの ふくろ">
          {FUKURO.map((f, i) => {
            const mine = got?.[0] === i;
            const n = got?.[i + 1];
            return (
              <button key={f.name} type="button" className={mine ? "nyx-pochi is-mine" : "nyx-pochi"} disabled={!!got} aria-label={got ? `${f.name}の ふくろ：${n}まい${mine ? "（えらんだ ふくろ）" : ""}` : `${f.name}の ふくろを あける`} onClick={() => choose(i)}>
                <span className="nyx-pochi-in">
                  <Pix rows={mine ? f.open : f.shut} />
                </span>
                <span className="nyx-pochi-n">{n === undefined ? f.name : `${n}\u00a0まい`}</span>
              </button>
            );
          })}
        </div>
        <p className="nyx-res" role="status">
          {got ? (
            <>
              <b className="keep">{`夢中コイン ${got[got[0] + 1]}\u00a0まい！`}</b> <span className="keep">{preview ? "（見本なので ふえません）" : "ことしも、よろしくね。"}</span>
            </>
          ) : (
            <Say parts={["すきな ふくろを", "1\u00a0つ えらんでね。"]} />
          )}
        </p>
        <ol className="nyx-stamps" aria-label="おとしだまを もらった 日">
          {NY_DAYS.map((name, i) => {
            const t = save.toshi[i + 1];
            return (
              <li key={name} className={`${t ? "is-got" : ""}${i + 1 === d ? " is-now" : ""}`}>
                <span aria-hidden="true">{i + 1}</span>
                <span className="sr-only">{`${name}：${t ? `${t[t[0] + 1]}まい もらった` : i + 1 === d ? "きょう" : "なし"}`}</span>
              </li>
            );
          })}
        </ol>
        <p className="nyx-note">
          <span className="keep">コインは、</span>
          <span className="keep">
            <a href="#hs-kc-h" onClick={(e) => jumpTo(e, "#hs-kc-h")}>
              しろの おきがえ
            </a>
            や
          </span>{" "}
          <span className="keep">おへやで つかえるよ。</span>
        </p>
      </div>
      <div className="nyx-b">
        {today && (
          <>
            <h3 className="nyx-h3">きょうの あそび</h3>
            <Go id={today.id} why={today.why} />
          </>
        )}
        <h3 className="nyx-h3">お正月の あそび</h3>
        <ul className="nyx-tiles is-row">
          {NY_GAMES.map((id) => (
            <Tile key={id} id={id} />
          ))}
        </ul>
      </div>
      {fall}
    </div>
  );
}

/* ───── 鏡びらき ───── */

const HITS = 5;
const PON = ["", "ぽん！", "ぽんっ！", "ぴしっ…", "ぱきっ！"] as const;
const SHIRUKO_COINS = 11;

function Kagamibiraki() {
  const { year, preview } = useNy();
  const [save, setSave] = useNySave(year, preview !== null);
  const [hits, setHits] = useState(0);
  const [fall, drop] = useFall(["#ffffff", "#c9d3e6", "#8a5a22", "#e2453c"]);
  const open = save.mochi;
  const pon = () => {
    if (open) return;
    primeAudio();
    const n = hits + 1;
    setHits(n);
    if (getSaved().sound) {
      playNote({ n: -14 + n, kind: "pop", v: 0.6 });
      playNote({ n: -5 + n * 2, kind: "box", v: 0.3 }, undefined, undefined, 0.03);
    }
    if (n < HITS) return;
    let won = false;
    setSave((s) => {
      if (s.mochi) return s;
      won = true;
      return { ...s, mochi: true };
    });
    if (!won) return;
    if (!preview) addCoins(SHIRUKO_COINS);
    chime([0, 4, 7, 12, 16, 19]);
    drop();
  };
  return (
    <>
      <h2 id="nyx-h" className="hm-h2 px-title nyx-h is-center">
        <span className="keep">きょうは</span> <span className="keep">鏡びらき</span>
      </h2>
      <div className={open ? "nyx-kb is-open" : "nyx-kb"} data-hit={hits % 2}>
        <button type="button" className="nyx-kb-b" disabled={open} onClick={pon}>
          <span className="nyx-kb-art" style={{ "--q": hits / (HITS - 1) } as CSSProperties} aria-hidden="true">
            {open ? (
              <Pix rows={SHIRUKO} className="nyx-kb-s" />
            ) : (
              <>
                <span key={hits} className={hits ? "nyx-kb-m is-hit" : "nyx-kb-m"}>
                  <Pix rows={KAGAMI} />
                  <Pix rows={HIBI} className="nyx-kb-h" />
                </span>
                <span key={`z${hits}`} className={hits ? "nyx-kb-z is-hit" : "nyx-kb-z"}>
                  <Pix rows={KIZUCHI} />
                </span>
              </>
            )}
          </span>
          <span className="nyx-btn">{open ? "おしるこが できた！" : "こづちで ぽん！"}</span>
        </button>
      </div>
      <p className="nyx-res" role="status">
        {open ? (
          <>
            <b className="keep">{`夢中コイン ${SHIRUKO_COINS}\u00a0まい！`}</b> <span className="keep">{preview ? "（見本なので ふえません）" : "ことしも、元気で いられますように。"}</span>
          </>
        ) : hits > 0 ? (
          <b>{PON[Math.min(hits, PON.length - 1)]}</b>
        ) : (
          <Say parts={["お正月の かがみもちを、", "ひらいて 食べる 日だよ。"]} />
        )}
      </p>
      <p className="nyx-note">
        <Say parts={["「切る」「割る」と 言わずに、", "「ひらく」と 言うんだって。", "1\u00a0月 15\u00a0日などに", "する ところも あるよ。"]} />
      </p>
      {fall}
    </>
  );
}

/* ───── 枠 ───── */

export function NyPanel() {
  const { phase, on, setOff } = useNy();
  /** ［しまう］［出す］を おした あと、入れかわった ほうの ボタンに 焦点を うつす（キーボードの 人が 迷わないように） */
  const [moved, setMoved] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (moved) btn.current?.focus({ preventScroll: true });
  }, [moved]);
  const turn = (v: boolean) => {
    setOff(v);
    setMoved((n) => n + 1);
  };
  if (!on)
    return (
      <div className="hm-wrap nyx-shut">
        <p>
          <span className="keep">お正月の かざりを</span> <span className="keep">しまって います。</span>
          <button ref={btn} type="button" className="nyx-off" onClick={() => turn(false)}>
            出す
          </button>
        </p>
      </div>
    );
  return (
    <section className={`nyx-panel is-${phase}`} aria-labelledby="nyx-h">
      <div className="hm-wrap">
        <div className="nyx-card">
          {phase === "shitaku" && <Shitaku />}
          {phase === "misoka" && <Misoka />}
          {phase === "shogatsu" && <Shogatsu />}
          {phase === "kagami" && <Kagamibiraki />}
          {phase !== "kagami" && (
            <p className="nyx-foot">
              <button ref={btn} type="button" className="nyx-off" onClick={() => turn(true)}>
                お正月の かざりを しまう
              </button>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
