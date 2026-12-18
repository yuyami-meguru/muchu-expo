"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { SecretCert } from "./secret-cert";
import { SECRETS, SECRET_TOTAL, titleOf, UNLOCK_AT } from "./secret-found";
import { jumpTo } from "./secret-menu";
import { foundCount, todayKey, update, useSaved } from "./secret-store";
import { whereOf } from "./secret-where";

/*
 * ひみつのノート：ひみつのホームにかくれている「ひみつ」の一覧と、見つけた数。
 * 2026-11-30 ユーザー「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」
 * 見つけたひみつは、その端末のブラウザにだけ残る（secret-store.ts）。UNLOCK_AT こで 9 つ目の演出が開く
 * v0.53.0：未発見の ヒントを 押すと、その 遊びの 所へ 行ける（secret-where.ts。きまった 所が ない ものは 押せない＝右の しるしが ない）
 */

const fmt = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** v0.45.0：一覧の見方（ひみつが 60 をこえたので、はじめは 見つけていないものから 12 こ） */
type View = "todo" | "found" | "all";
const FIRST = 12;

export function SecretNotebook() {
  const saved = useSaved();
  const n = foundCount(saved);
  const open9 = n >= UNLOCK_AT;
  /** えらんだ見方（えらぶ前は、見つけていないもの。ぜんぶ見つけたら、見つけたもの） */
  const [picked, setPicked] = useState<View | null>(null);
  const [more, setMore] = useState(false);
  const view: View = picked ?? (n >= SECRET_TOTAL ? "found" : "todo");
  const total = view === "all" ? SECRET_TOTAL : view === "found" ? n : SECRET_TOTAL - n;
  const left = Math.max(0, total - FIRST);
  const VIEWS: { id: View; name: string; n: number }[] = [
    { id: "todo", name: "未発見", n: SECRET_TOTAL - n },
    { id: "found", name: "見つけた", n },
    { id: "all", name: "ぜんぶ", n: SECRET_TOTAL },
  ];
  // 出す番号（見方に合うものを、上から。［もっと見る］までは 12 こ）
  let no = 0;
  const rows = SECRETS.map((s) => {
    const at = saved.found[s.id];
    const hit = view === "all" || (view === "found") === !!at;
    return { s, at, show: hit && (more || no++ < FIRST) };
  });
  return (
    <section className="hm-sec hs-nb" aria-labelledby="hs-nb-h">
      <div className="hm-wrap">
        <h2 id="hs-nb-h" className="hm-h2 px-title">
          ひみつのノート
        </h2>
        <p className="hm-lead">
          <span className="keep">このページには、</span>
          <span className="keep">{`ひみつが ${SECRET_TOTAL} こ`}</span>
          <span className="keep">かくれています。</span>
          <span className="keep">見つけたひみつは、</span>
          <span className="keep">この端末にだけ記録されます。</span>
        </p>
        <div className="hs-nb-meter">
          <Sprite name={open9 ? "trophy" : "sparkle"} size={40} />
          <div className="hs-nb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={SECRET_TOTAL} aria-valuenow={n} aria-label="見つけたひみつ">
            <i style={{ width: `${(n / SECRET_TOTAL) * 100}%` }} />
            <b style={{ left: `${(UNLOCK_AT / SECRET_TOTAL) * 100}%` }} aria-hidden="true" />
          </div>
          <p className="hs-nb-count">
            <b>{n}</b> / {SECRET_TOTAL}
          </p>
        </div>
        <TitleLine n={n} />
        <VisitStamps days={saved.days} />
        <p className={open9 ? "hs-nb-next is-open" : "hs-nb-next"}>
          {open9 ? "9 つ目の演出が開きました！ 白紙の演出の、いちばん下にあります。" : `あと ${UNLOCK_AT - n} こ見つけると、9 つ目の演出が開きます。`}
        </p>
        <div className="hs-nb-views" role="group" aria-label="ひみつの一覧の 見方">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => {
                setPicked(v.id);
                setMore(false);
              }}
            >
              {`${v.name} ${v.n}`}
            </button>
          ))}
        </div>
        {view !== "found" && n < SECRET_TOTAL && (
          <p className="hs-nb-tip">
            <span className="keep">右に しるしの ある ヒントを 押すと、</span> <span className="keep">その 遊びへ 行けます。</span>
          </p>
        )}
        <ol className="hs-nb-list">
          {rows.map(({ s, at, show }) => {
            const hidden = "hidden" in s && s.hidden;
            const go = at ? undefined : whereOf(s.id);
            const body = (
              <>
                {/* 番号は出さない（「8 つの白紙」などの数と並んで読みにくい） */}
                <span className="hs-nb-no" aria-hidden="true">
                  {at ? "★" : "？"}
                </span>
                <span className="hs-nb-name">
                  {at || !hidden ? s.name : "？？？"}
                  <span className="sr-only">{at ? "（見つけた）" : "（未発見）"}</span>
                </span>
                <span className="hs-nb-hint">{at ? `${fmt(at)} に見つけた` : s.hint}</span>
              </>
            );
            return (
              <li key={s.id} className={at ? "is-found" : ""} hidden={!show}>
                {go ? (
                  <a className="hs-nb-row is-go" href={go} onClick={(e) => jumpTo(e, go)}>
                    {body}
                  </a>
                ) : (
                  <div className="hs-nb-row">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
        {total === 0 && <p className="hs-nb-none">{view === "found" ? "見つけたひみつが、ここに ならびます。" : "ぜんぶ 見つけました！"}</p>}
        {left > 0 && (
          <p className="hs-nb-more">
            <button type="button" className="hm-btn" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? "たたむ" : `もっと見る（あと ${left}\u00a0こ）`}
            </button>
          </p>
        )}
        {/* v0.37.0：ぜんぶ見つけた人の認定証（secret-cert.tsx） */}
        <SecretCert />
        <ResetNote />
      </div>
    </section>
  );
}

const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];

/** いまの称号と、次の称号まであと何こ（v0.36.0） */
function TitleLine({ n }: { n: number }) {
  const t = titleOf(n, SECRET_TOTAL);
  return (
    <p className="hs-nb-title">
      <span className="hs-nb-title-k">いまの称号</span>
      <b>{t.name}</b>
      {t.next && <span className="hs-nb-title-n">{`あと ${t.next.need}\u00a0こで「${t.next.name}」`}</span>}
    </p>
  );
}

/**
 * 毎日のスタンプ（v0.34.0）：このページに来た日に、スタンプ（色のついたバンダナ）。きょうから 14 日前まで。
 * ちがう日に 3 回来ると、ひみつ「また来たよ」（secret-store.ts の recordVisit）
 */
const noop = () => () => {};
/** 画面（ブラウザ）で動いているか。サーバーで描くときは false（日づけはその端末の時計で数えるため、サーバーでは出さない） */
const useIsClient = () => useSyncExternalStore(noop, () => true, () => false);
const daysBack = (k: number) => {
  const d = new Date();
  d.setDate(d.getDate() - k);
  return d;
};

function VisitStamps({ days }: { days: string[] }) {
  const client = useIsClient();
  if (!client) return <div className="hs-stamps" aria-hidden="true" />;
  const list = Array.from({ length: 14 }, (_, k) => {
    const d = daysBack(13 - k);
    return { key: todayKey(d), label: `${d.getMonth() + 1}/${d.getDate()}`, isToday: k === 13 };
  });
  return (
    <div className="hs-stamps">
      <p className="hs-stamps-t">
        来た日のスタンプ<span>{`（これまでに ${days.length} 日）`}</span>
      </p>
      <ol className="hs-stamps-list">
        {list.map((x, k) => {
          const got = days.includes(x.key);
          return (
            <li key={x.key} className={`${got ? "is-got" : ""}${x.isToday ? " is-today" : ""}`}>
              <Sprite name="bandana" size={26} style={{ color: got ? DYES[k % 8] : "#ffffff" }} />
              <span>{x.label}</span>
              <span className="sr-only">{got ? "来た" : "来ていない"}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** ノートを白紙にもどす（2 回押すと消える。音・開くたびの設定は残す） */
function ResetNote() {
  const [ask, setAsk] = useState(false);
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const press = () => {
    if (!ask) {
      setAsk(true);
      clearTimeout(t.current);
      t.current = window.setTimeout(() => setAsk(false), 4000);
      return;
    }
    clearTimeout(t.current);
    setAsk(false);
    // 来た日のスタンプも白紙に（残すと、次に開いたときにすぐ「また来たよ」が付く）
    update((s) => ({ ...s, seen: {}, found: {}, drops: 0, mikuji: [], toys: [], notes: [], copyBest: 0, days: [], mission: { day: "", prog: {}, done: false } }));
  };
  return (
    <p className="hs-nb-reset">
      <button type="button" className={ask ? "hm-btn hs-nb-reset-btn is-ask" : "hm-btn hs-nb-reset-btn"} onClick={press}>
        {ask ? "もう一度押すと、ノートを白紙にもどします" : "ノートを白紙にもどす"}
      </button>
    </p>
  );
}
