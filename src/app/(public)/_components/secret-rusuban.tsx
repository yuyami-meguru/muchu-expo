"use client";

/*
 * v0.42.0（2026-12-02 ユーザー「12 周目も足す」＝「進めていいよ」）：おるすばん。
 * ひみつのホームを開いたまま、ほかのアプリやタブへ行って、しばらくしてからもどると、しろが「おかえり！」と言う。
 * - 見えなくなったら：タブの名前を「しろ：まってるね…」に（パソコンのタブで見える）。1 分たつと「しろ：すやすや…」。
 *   もどったら「しろ：おかえり！」を少し出して、元の名前に
 * - 90 秒以上はなれてからもどると：知らせ「おかえり！」と、しろが何をしてまっていたか（はなれていた長さで変わる）。10 分に 1 回まで
 * - 3 分以上はなれてからもどると：ひみつ「おるすばん」（rusuban。hidden）
 * - 画面には何も置かない（知らせは secret-toast.tsx）
 * 手元（next dev）だけ：window.__muchuRusu(ミリ秒) で、その長さだけはなれて、もどったことにする
 */
import { useEffect } from "react";
import { emit, unlock } from "./secret-store";

const stamp = () => Date.now();
const rnd = () => Math.random();

const AWAY_TITLE = "しろ：まってるね…";
const SLEEP_TITLE = "しろ：すやすや…";
const BACK_TITLE = "しろ：おかえり！";
const OURS = new Set([AWAY_TITLE, SLEEP_TITLE, BACK_TITLE]);
/** タブの名前が「すやすや」になるまで */
const SLEEP_MS = 60_000;
/** もどったときの名前を出しておく長さ */
const BACK_MS = 2_500;
/** 「おかえり！」を言う、はなれていた長さ（これより短いと言わない）と、言う間かく */
const GREET_MIN = 90_000;
const GREET_GAP = 10 * 60_000;
/** ひみつになる、はなれていた長さ */
const SECRET_MIN = 3 * 60_000;

/** はなれていた長さで、しろがしていたこと（数と単位のあいだは折り返さない空白） */
const SHORT = [
  "バンダナを たたんで、まっていたよ。",
  "8 色の絵の具を ならべて、まっていたよ。",
  "ドレミファソラシドを れんしゅうしていたよ。",
  "かみひこうきを 3 回 とばしていたよ。",
  "ページの すみっこで、かくれんぼしていたよ。",
  "空を ながめて、まっていたよ。",
];
const MID = [
  "すこし おひるねしていたよ。",
  "白紙に、絵を 1 まい かいていたよ。",
  "オルゴールで、1 曲 つくっていたよ。",
  "きりえで、雪の結晶を つくっていたよ。",
  "さいころを ふって、ひとりで すごろくしていたよ。",
];
const LONG = ["ずっと まっていたよ。また 会えて うれしい！", "お茶を のみながら、ゆっくり まっていたよ。"];
const NIGHT = "ひと晩、まっていたよ。また 会えて うれしい！";
const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];

/** はなれていた長さから、しろがしていたこと（前と同じものは選ばない） */
function whatShiroDid(away: number, last: string): string {
  if (away >= 8 * 3_600_000) return NIGHT;
  const list = away >= 30 * 60_000 ? LONG : away >= 5 * 60_000 ? MID : SHORT;
  const from = list.filter((t) => t !== last);
  return from[Math.floor(rnd() * from.length)] ?? list[0];
}

export function SecretRusuban() {
  useEffect(() => {
    let savedTitle = "";
    let awayAt = 0;
    let lastGreet = -Infinity;
    let lastText = "";
    let sleepT = 0;
    let backT = 0;

    const setTitle = (t: string) => {
      if (!OURS.has(document.title)) savedTitle = document.title;
      document.title = t;
    };
    const restoreTitle = () => {
      if (OURS.has(document.title) && savedTitle) document.title = savedTitle;
    };

    const onHidden = (now: number) => {
      awayAt = now;
      window.clearTimeout(backT);
      window.clearTimeout(sleepT);
      setTitle(AWAY_TITLE);
      sleepT = window.setTimeout(() => {
        if (document.title === AWAY_TITLE) document.title = SLEEP_TITLE;
      }, SLEEP_MS);
    };
    const onVisible = (now: number) => {
      window.clearTimeout(sleepT);
      if (!awayAt) return;
      const away = now - awayAt;
      awayAt = 0;
      setTitle(BACK_TITLE);
      backT = window.setTimeout(restoreTitle, BACK_MS);
      if (away >= GREET_MIN && now - lastGreet >= GREET_GAP) {
        lastGreet = now;
        lastText = whatShiroDid(away, lastText);
        emit({ type: "toast", title: "おかえり！", sub: `しろは、${lastText}`, color: COLORS[Math.floor(rnd() * COLORS.length)] });
      }
      if (away >= SECRET_MIN) unlock("rusuban");
    };
    const onChange = () => {
      if (document.visibilityState === "hidden") onHidden(stamp());
      else onVisible(stamp());
    };
    document.addEventListener("visibilitychange", onChange);

    // 手元だけ：はなれて、もどったことにする
    const dev = process.env.NODE_ENV !== "production";
    if (dev) {
      (window as unknown as { __muchuRusu?: (ms: number) => void }).__muchuRusu = (ms: number) => {
        const now = stamp();
        onHidden(now - ms);
        onVisible(now);
      };
    }
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      window.clearTimeout(sleepT);
      window.clearTimeout(backT);
      restoreTitle();
      if (dev) delete (window as unknown as { __muchuRusu?: unknown }).__muchuRusu;
    };
  }, []);
  return null;
}
