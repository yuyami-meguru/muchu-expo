import Link from "next/link";
import { cookies } from "next/headers";
import { Fragment } from "react";
import { Icon } from "@/components/icons";
import { LiveShopBadges } from "@/components/live/live-parts";
import { Sprite } from "@/components/pixel/sprites";
import { getSetting, loadAll } from "@/lib/store";
import { AWARD_KEY, parseAward } from "./award/award-data";
import { EVENT, VENUE } from "@/lib/venue";
import { allSchedule } from "@/lib/schedule";
import { radioShown } from "@/lib/radio-shop";
import { Countdown } from "./_components/countdown";
import { DayStrip, HeroCta, HeroSection } from "./_components/hero-parts";
import { HomeTop } from "./_components/home-top";
import { NowSection } from "./_components/now-section";
import { ShareButton } from "./_components/share-button";
import { SurveyEntry } from "./_components/survey-entry";
import { InPhase } from "./_components/in-phase";
import { SecretHome } from "./_components/secret-home";
import { OPENING_COOKIE, OPENING_EVERY_COOKIE, OPENING_LAST_COOKIE, SECRET_FROM } from "@/lib/ops";
import { FIRST_PATTERN, isPatternId, patternOf, pickPattern, type PatternId } from "./_components/opening/meta";
import { cardIndex } from "./_components/secret-card-data";
import "./home.css";

// 学校のサイトにある PDF は、正しくはチラシ（パンフレットではない。2026-11-26 のユーザーの指摘）
const FLYER = "https://www.kodaikoko.ed.jp/encourage/img/mutyubanpaku_261128.pdf";

/**
 * いまの時刻。手元（next dev）だけ、クッキー dev-now（日時の文字か、ミリ秒の数）で変えられる
 * （ひみつのホームを前もって確かめるため。本番では読まない）
 */
async function homeNow() {
  if (process.env.NODE_ENV !== "production") {
    const v = (await cookies()).get("dev-now")?.value ?? "";
    const t = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return Date.now();
}

/**
 * ひみつのホームを開いたときに、演出を出すか・どれを出すか（v0.32.0）。
 * 館内の地図の QR から来たとき（?qr=）・［開くたびに演出を見る］の人（hs-every）はいつも、ふつうはブラウザを閉じるまでに 1 回（hs-opened）。
 * はじめての人は「にじみ」、前に見たことがある人（hs-last）は、前とちがう演出をおまかせで
 */
function chooseOpening(qr: unknown, hs: unknown, m: unknown, jar: Awaited<ReturnType<typeof cookies>>): { id: PatternId; fromQr: boolean; gift?: boolean; msg?: number } | undefined {
  const fromQr = typeof qr === "string" && qr !== "";
  // v0.32.1：［この演出を送る］のリンク（/?hs=<演出>）から来たときは、いつもその演出を出す（ひみつの 9 つ目は送れない）
  // v0.34.0：白紙のメッセージカード（&m=<ことばの番号>）なら、白紙にそのことばを出す
  if (isPatternId(hs) && !patternOf(hs).secret) return { id: hs, fromQr, gift: true, msg: cardIndex(m) };
  const every = jar.get(OPENING_EVERY_COOKIE)?.value === "1";
  if (!fromQr && !every && jar.get(OPENING_COOKIE)?.value === "1") return undefined;
  const last = jar.get(OPENING_LAST_COOKIE)?.value;
  return { id: isPatternId(last) ? pickPattern(last, Math.random()) : FIRST_PATTERN, fromQr };
}

/**
 * ホーム。開催日の次の日（11/29）の 0:00 からは、ひみつのホーム（_components/secret-home.tsx）に替わる。
 * ふだんは上から：（あれば）終了のごあいさつ・アワード・ON AIR → 表紙 → 流れる帯 → いまの様子 → 入口のカード → 部門 → 万博ってなに？。
 * 当日（朝・開催中）は表紙を低くし、ボタンを［マップ］［このあと］に、表紙の下に「売り切れ・次の送迎バス」の 1 行を出す
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ shops, depts, places, areas }, awardRaw, now] = await Promise.all([loadAll(), getSetting(AWARD_KEY), homeNow()]);
  const award = parseAward(awardRaw);
  const visible = shops.filter((s) => !s.hidden);
  if (now >= SECRET_FROM) {
    const deptCount = depts.filter((d) => visible.some((s) => s.dept === d.id)).length;
    // 白紙から色が広がる演出：館内の地図の QR から来たとき（?qr=。proxy.ts・docs/2f・3f）はいつも、ふつうはブラウザを閉じるまでに 1 回
    const [sp, jar] = await Promise.all([searchParams, cookies()]);
    const opening = chooseOpening(sp.qr, sp.hs, sp.m, jar);
    return <SecretHome now={now} shopNames={visible.map((s) => s.name)} deptCount={deptCount} awardTitle={award.title} opening={opening} />;
  }
  // 校内ラジオを隠しているあいだは、入口のカードを出さない（radio-shop.ts）
  const radioOn = radioShown(shops);
  const names = Object.fromEntries(visible.map((s) => [s.id, { shop: s.name, items: Object.fromEntries(s.menu.map((m) => [m.id, m.name])) }]));
  const { timed } = allSchedule(shops, depts, { places, areas });
  const marquee = visible.flatMap((s) => (s.menu.length ? s.menu.map((m) => m.name) : [s.name])).slice(0, 14);

  return (
    <>
      {/* 表紙より上：終了のごあいさつ・夢中アワードの発表・ラジオの放送中・（終了後）アンケートと帰りのバス */}
      <HomeTop awardTitle={award.title} />

      {/* 表紙（学校のパンフレットの表紙と同じ並び） */}
      <HeroSection>
        <div className="hm-sprites" aria-hidden="true">
          <Sprite name="camera" size={150} className="sp sp-camera" />
          <Sprite name="controller" size={110} className="sp sp-controller" />
          <Sprite name="cube" size={64} className="sp sp-cube" />
          <Sprite name="guitar" size={150} className="sp sp-guitar" />
          <Sprite name="ball" size={110} className="sp sp-ball" />
          <Sprite name="sneaker" size={110} className="sp sp-sneaker" />
          <Sprite name="skate" size={150} className="sp sp-skate" />
          <Sprite name="note" size={40} className="sp sp-note" />
        </div>
        <div className="hm-wrap hm-hero-in">
          {/* 主催・学校名は区切り（空白）ごとにまとめて折り返す（「エン｜カレッジ」のように途中で切れないように） */}
          <p className="hm-org">
            {EVENT.organizer.split(" ").map((w, i) => (
              <Fragment key={i}>
                {i > 0 && " "}
                <span className="keep">{w}</span>
              </Fragment>
            ))}
          </p>
          <h1 className="hm-title px-title">
            <span className="t1">エンカレ</span>
            <span className="t2">夢中万博</span>
          </h1>
          <dl className="hm-when">
            <div>
              <dt>日時</dt>
              <dd className="hm-date">
                <span>
                  <span aria-hidden="true">2026.11.28</span>
                  <span className="sr-only">2026年11月28日</span>
                </span>
                <span className="hm-dow">
                  土<span className="sr-only">曜日</span>
                </span>
                <span className="hm-hours nowrap">{EVENT.hours}</span>
              </dd>
            </div>
            <div>
              <dt>場所</dt>
              <dd className="hm-place">
                {VENUE.name.split(" ").map((w, i) => (
                  <Fragment key={i}>
                    {i > 0 && " "}
                    <span className="keep">{w}</span>
                  </Fragment>
                ))}
              </dd>
            </div>
          </dl>
          <p className="hm-count px-box">
            <Countdown />
          </p>
          <HeroCta hasNext={timed.length > 0} />
          <DayStrip names={names} />
        </div>
      </HeroSection>

      {/* 流れる帯（2 回流れたら止まる。押したり、指・マウスをのせたりしたら止まる） */}
      <div className="hm-marquee" aria-hidden="true">
        <div className="hm-track">
          {[...marquee, ...marquee].map((t, i) => (
            <span key={i}>
              {t}
              <b>◆</b>
            </span>
          ))}
        </div>
      </div>

      {/* いまの様子（開催前・当日・終了後で出し方が変わる） */}
      <NowSection names={names} timed={timed} />

      {/* 入口のカード */}
      <section className="hm-sec hm-sec--alt" aria-label="見たいものを選ぶ">
        <div className={radioOn ? "hm-wrap hm-doors" : "hm-wrap hm-doors hm-doors--3"}>
          <Link href="/shops" className="hm-door tone-green">
            <Sprite name="cube" size={40} />
            <span className="hm-door-t">お店・出し物</span>
            <span className="hm-door-s">メニュー・値段・当日の流れ・お店の思い</span>
          </Link>
          <Link href="/map" className="hm-door tone-blue">
            <Sprite name="controller" size={44} />
            <span className="hm-door-t">マップ</span>
            <span className="hm-door-s">どこで何をしているか（外・知育館の各階）</span>
          </Link>
          <Link href="/info" className="hm-door tone-purple">
            <Sprite name="sneaker" size={44} />
            <span className="hm-door-t">ご来場の方へ</span>
            <span className="hm-door-s">無料送迎バス・駐車場・行き方・困ったときは</span>
          </Link>
          {radioOn && (
            <Link href="/radio" className="hm-door tone-orange">
              <Sprite name="guitar" size={44} />
              <span className="hm-door-t">校内ラジオ</span>
              <span className="hm-door-s">番組表を見る・メッセージを送る</span>
            </Link>
          )}
        </div>
      </section>

      {/* アンケートへの入口（当日・受け付けているとき。開催前は答えようがないので出さない。終了後は表紙より上に出す） */}
      <InPhase only={["morning", "during"]}>
        <section className="hm-survey-wrap" aria-label="アンケート">
          <div className="hm-wrap">
            <SurveyEntry />
          </div>
        </section>
      </InPhase>

      {/* 部門 */}
      <section className="hm-sec" aria-labelledby="pav-h">
        <div className="hm-wrap">
          <h2 id="pav-h" className="hm-h2 px-title">
            部門
          </h2>
          <div className="hm-pavs">
            {depts
              .filter((d) => visible.some((s) => s.dept === d.id))
              .map((d, i) => {
                const list = visible.filter((s) => s.dept === d.id);
                return (
                  <div key={d.id} className={`hm-pav tone-${d.color}`}>
                    <div className="hm-pav-head">
                      <span className="hm-pav-no" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <h3>{d.name}</h3>
                      {d.tagline && <p>{d.tagline}</p>}
                    </div>
                    <ul>
                      {list.map((s) => (
                        <li key={s.id}>
                          <Link href={`/shops/${s.id}`}>
                            <span className="hm-pav-main">
                              <span className="hm-pav-name">{s.name}</span>
                              <LiveShopBadges shopId={s.id} />
                            </span>
                            <Icon name="右へ" size={18} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
          </div>
        </div>
      </section>

      {/* エンカレ夢中万博ってなに？（パンフレットの文） */}
      <section className="hm-sec hm-sec--alt" aria-labelledby="about-h">
        <div className="hm-wrap">
          <div className="hm-about">
            {/* 切れ目は「エンカレ｜夢中万博って｜なに？」だけ（幅によって「…ってな｜に？」「…万｜博って」と切れていた。2026-11-26 の点検） */}
            <h2 id="about-h" className="hm-h2 px-title hm-about-h" data-no-phrase>
              エンカレ
              <wbr />
              夢中万博って
              <wbr />
              なに？
            </h2>
            <p>
              「エンカレ夢中万博」は、生徒たちの<strong>夢中を表現する</strong>行事です。
            </p>
            <p>体験・エンカレ茶屋・地域の 3 つの部門に分かれた全体での取り組みだけでなく、演奏、絵画、工作、昆虫、古銭など、個人の夢中もさまざまなカタチで表現する予定です。</p>
            <p>エンカレ夢中万博を通して、生徒たちのさまざまな夢中をぜひご覧ください。</p>
            <p className="hm-links">
              <a href={FLYER} target="_blank" rel="noopener noreferrer">
                チラシ（PDF・別の画面で開きます）
              </a>
              <a href={EVENT.instagram} target="_blank" rel="noopener noreferrer">
                準備の様子（Instagram・別の画面で開きます）
              </a>
            </p>
            <ShareButton path="/" title={`エンカレ夢中万博 ${EVENT.date} ${EVENT.hours}`} className="hm-share" />
            <Sprite name="paint" size={56} className="hm-about-sp" />
          </div>
        </div>
      </section>
    </>
  );
}
