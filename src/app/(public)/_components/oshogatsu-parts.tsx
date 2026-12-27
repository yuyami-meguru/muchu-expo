"use client";

/*
 * お正月モードの、ひみつのホームへの さしこみ口（v0.54.0）。中身の 重い もの（かざりだな・パネル。絵も）は、お正月モードの 日にだけ 読みこむ
 */
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { NY_DAYS, NY_PREVIEWS, dowOf, etoOf } from "@/lib/oshogatsu";
import { useNy } from "./oshogatsu-core";

const Dana = dynamic(() => import("./oshogatsu-dana").then((m) => m.NyDana));
const Panel = dynamic(() => import("./oshogatsu-panel").then((m) => m.NyPanel));

/** 表紙の 枠。1/1〜7 は 題字と 手紙の ふちが 赤に なる（色は secret.css の .hs-hero.is-nyx） */
export function NyHero({ children }: { children: ReactNode }) {
  const { on, phase } = useNy();
  // has-dana：すぐ下に かざりだなが ある（雪だるまの 置き場所＝secret-sky.tsx）
  const cls = ["hs-hero", on && phase === "shogatsu" && "is-nyx", on && phase !== "kagami" && "has-dana"].filter(Boolean).join(" ");
  return (
    <section className={cls} aria-labelledby="hs-title">
      {children}
    </section>
  );
}

/** 表紙の 字。1/1〜7 だけ「あけまして おめでとう！」に（ほかの 日は、いつもの 字＝children） */
export function NyHeroText({ chip, children }: { chip: ReactNode; children: ReactNode }) {
  const { on, phase, day, year } = useNy();
  if (!on || phase !== "shogatsu") return children;
  const d = Number(day.slice(8));
  return (
    <>
      <h1 id="hs-title" className="px-title hs-title">
        <span className="t1">あけまして</span>
        <span className="t2">おめでとう！</span>
      </h1>
      <p className="hs-when">
        <span aria-hidden="true">{`${year}.1.${d}`}</span>
        <span className="sr-only">{`${year}年1月${d}日`}</span>
        <span className="hm-dow">
          {dowOf(day)}
          <span className="sr-only">曜日</span>
        </span>
        <span className="hs-when-t">{`${NY_DAYS[d - 1]}・${etoOf(year)}年`}</span>
        {chip}
      </p>
      <div className="hs-letter">
        <p className="hs-letter-t">
          旧年中は、エンカレ夢中万博に来てくださり、ありがとうございました。
        </p>
        <p>
          {`${year} 年が、あなたの色で、いい年になりますように。`}
          <span className="keep">ひみつのホームは、</span>
          <span className="keep">お正月も遊べます。</span>
        </p>
      </div>
    </>
  );
}

/** かざりだな（表紙の すぐ下。鏡びらきの 日は、かざりを しまった あとなので 出さない） */
export function NyDanaSlot() {
  const { on, phase } = useNy();
  return on && phase !== "kagami" ? <Dana /> : null;
}

/** したく・大みそか・お正月・鏡びらきの 札（しまって いる あいだは［出す］の 1 行だけ） */
export function NyPanelSlot() {
  const { phase } = useNy();
  return phase === "none" ? null : <Panel />;
}

/** 見本の 帯（/?oshogatsu=…の ときだけ）。日を えらび直せる。ページごと 読み直す（サーバーが その 日の 表紙を 描くように） */
export function NyPreviewBar() {
  const { preview } = useNy();
  if (!preview) return null;
  return (
    <nav className="nyx-pv" aria-label="お正月モードの 見本">
      <p>
        <b className="keep">お正月モードの 見本</b> <span className="keep">見本の おとしだまと</span>{" "}
        <span className="keep">かざりつけは、のこりません。</span>
      </p>
      <ul>
        {NY_PREVIEWS.map((p) => (
          <li key={p.id}>
            <a href={`/?oshogatsu=${p.id}`} aria-current={p.id === preview ? "page" : undefined}>
              {p.name}
            </a>
          </li>
        ))}
        <li>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="is-end">
            おわる
          </a>
        </li>
      </ul>
    </nav>
  );
}
