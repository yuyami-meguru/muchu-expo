"use client";

import { useState, type CSSProperties } from "react";
import { PUBLIC_PATTERNS, pickPattern, type PatternId } from "./opening/meta";
import { CARD_MESSAGES } from "./secret-card-data";
import { emit, requestPlay, unlock } from "./secret-store";

/*
 * 白紙のメッセージカード（v0.34.0）。2026-11-30 ユーザー「4 周目も足す」
 * ことば（決まった 8 つから）と演出を選んで、リンクで送る。開いた人の白紙に、そのことばが出てから演出が始まる（page.tsx の ?hs=&m=）。
 * 自由に書ける欄にはしない（学校の行事のサイトに、だれでも好きな文を出せないように）
 */

/** おまかせの演出を選ぶ（押したときだけ呼ぶ） */
const randomPattern = () => pickPattern(undefined, Math.random());

export function SecretCard() {
  const [msg, setMsg] = useState(0);
  // null はおまかせ
  const [pattern, setPattern] = useState<PatternId | null>(null);
  const [copied, setCopied] = useState(false);
  const chosenName = pattern ? PUBLIC_PATTERNS.find((p) => p.id === pattern)?.name : "おまかせ";

  const preview = () => requestPlay([pattern ?? randomPattern()], "one", msg);

  const send = async () => {
    const id = pattern ?? randomPattern();
    const url = `${location.origin}/?hs=${id}&m=${msg}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: `白紙のメッセージカード「${CARD_MESSAGES[msg]}」`, text: "エンカレ夢中万博のひみつのホームから、メッセージカードが届きました", url });
        unlock("card");
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      unlock("card");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
      emit({ type: "toast", title: "カードのリンクをコピーしました", sub: "LINE などにはりつけて送ってね" });
    } catch {
      window.prompt("このリンクを送ってください", url);
      unlock("card");
    }
  };

  return (
    <section className="hm-sec hs-card" aria-labelledby="hs-card-h">
      <div className="hm-wrap">
        <h2 id="hs-card-h" className="hm-h2 px-title">
          白紙のメッセージカード
        </h2>
        <p className="hm-lead">
          <span className="keep">ことばと演出をえらんで、</span>
          <span className="keep">リンクで送れます。</span>
          <span className="keep">開いた人の白紙に、</span>
          <span className="keep">そのことばが出てから</span>
          <span className="keep">演出が始まります。</span>
        </p>
        <div className="hs-card-grid">
          {/* 見本のカード（白紙に、選んだことば） */}
          <div className="hs-card-pv" aria-hidden="true">
            <span className="hs-card-pv-k">メッセージカード</span>
            <span className="hs-card-pv-msg">{CARD_MESSAGES[msg]}</span>
            <span className="hs-card-pv-p">演出：{chosenName}</span>
          </div>
          <div className="hs-card-ctl">
            <p className="hs-card-l" id="hs-card-msg-l">
              ことば
            </p>
            <div className="hs-card-msgs" role="group" aria-labelledby="hs-card-msg-l">
              {CARD_MESSAGES.map((m, i) => (
                <button key={m} type="button" aria-pressed={msg === i} onClick={() => setMsg(i)}>
                  {m}
                </button>
              ))}
            </div>
            <p className="hs-card-l" id="hs-card-pat-l">
              演出
            </p>
            <div className="hs-card-pats" role="group" aria-labelledby="hs-card-pat-l">
              <button type="button" aria-pressed={pattern === null} onClick={() => setPattern(null)}>
                おまかせ
              </button>
              {PUBLIC_PATTERNS.map((p) => (
                <button key={p.id} type="button" aria-pressed={pattern === p.id} style={{ "--c": p.color } as CSSProperties} onClick={() => setPattern(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
            <div className="hs-card-bar">
              <button type="button" className="hm-btn" onClick={preview}>
                ためしに見る
              </button>
              <button type="button" className="hm-btn hm-btn--main" onClick={() => void send()}>
                {copied ? "コピーしました" : "カードを送る"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
