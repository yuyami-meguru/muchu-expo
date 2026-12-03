import dynamic from "next/dynamic";
import Link from "next/link";
import { Sprite } from "@/components/pixel/sprites";
import { CLOSE_AT, DAY_END, DAY_START, OPEN_AT } from "@/lib/ops";
import { EVENT } from "@/lib/venue";
import type { PatternId } from "./opening/meta";
import { SecretAdvent } from "./secret-advent";
import { CountUp } from "./secret-count";
import { SecretHide } from "./secret-hide";
import { DaysChip } from "./secret-days";
import { SecretKuzure } from "./secret-kuzure";
import { SecretMenu } from "./secret-menu";
import { SecretMission } from "./secret-mission";
import { SecretNewYear } from "./secret-newyear";
import { SecretNotebook } from "./secret-notebook";
import { SecretNurie } from "./secret-nurie";
import { SecretStage } from "./secret-opening";
import { Bandanas, SecretTop } from "./secret-parts";
import { SecretRusuban } from "./secret-rusuban";
import { SecretTheater } from "./secret-theater";
import { SecretSky } from "./secret-sky";
import { SecretToast } from "./secret-toast";
import { SecretBadge, SecretToys } from "./secret-toys";
import { SecretXmas } from "./secret-xmas";
import { SecretYurayura } from "./secret-yurayura";
import { SecretZorome } from "./secret-zorome";
import "../secret.css";

/*
 * v0.44.0：下のほうの遊びは、はじめの読みこみを軽くするために、別のファイル（チャンク）に分ける。
 * サーバーの HTML・見た目は同じ（dynamic でもサーバーで描く）。画面が動き出すのは、読みこんだ順
 */
const SecretCard = dynamic(() => import("./secret-card").then((m) => m.SecretCard));
const SecretCloset = dynamic(() => import("./secret-closet").then((m) => m.SecretCloset));
const SecretStory = dynamic(() => import("./secret-story").then((m) => m.SecretStory));
const SecretMusicBox = dynamic(() => import("./secret-musicbox").then((m) => m.SecretMusicBox));
const SecretRhythm = dynamic(() => import("./secret-rhythm").then((m) => m.SecretRhythm));
const SecretJump = dynamic(() => import("./secret-jump").then((m) => m.SecretJump));
const SecretMicro = dynamic(() => import("./secret-micro").then((m) => m.SecretMicro));
const SecretSumo = dynamic(() => import("./secret-sumo").then((m) => m.SecretSumo));
const SecretDaruma = dynamic(() => import("./secret-daruma").then((m) => m.SecretDaruma));
const SecretHoi = dynamic(() => import("./secret-hoi").then((m) => m.SecretHoi));
const SecretPaint = dynamic(() => import("./secret-paint").then((m) => m.SecretPaint));
const SecretFrame = dynamic(() => import("./secret-frame").then((m) => m.SecretFrame));
const SecretFuku = dynamic(() => import("./secret-fuku").then((m) => m.SecretFuku));
const SecretKirie = dynamic(() => import("./secret-kirie").then((m) => m.SecretKirie));
const SecretCapsule = dynamic(() => import("./secret-capsule").then((m) => m.SecretCapsule));
const SecretMatch = dynamic(() => import("./secret-match").then((m) => m.SecretMatch));
const SecretMachigai = dynamic(() => import("./secret-machigai").then((m) => m.SecretMachigai));
const SecretQuiz = dynamic(() => import("./secret-quiz").then((m) => m.SecretQuiz));
const SecretSugoroku = dynamic(() => import("./secret-sugoroku").then((m) => m.SecretSugoroku));
const SecretRadio = dynamic(() => import("./secret-radio").then((m) => m.SecretRadio));
const SecretTogether = dynamic(() => import("./secret-together").then((m) => m.SecretTogether));
const SecretTimeCapsule = dynamic(() => import("./secret-tcap").then((m) => m.SecretTimeCapsule));
const SecretMikuji = dynamic(() => import("./secret-mikuji").then((m) => m.SecretMikuji));
const SecretRoom = dynamic(() => import("./secret-room").then((m) => m.SecretRoom));
const SecretReversi = dynamic(() => import("./secret-reversi").then((m) => m.SecretReversi));
const SecretGarden = dynamic(() => import("./secret-garden").then((m) => m.SecretGarden));


/**
 * ひみつのホーム。開催日の次の日（11/29）の 0:00 から、ホームをこれに替える（page.tsx。ops.ts の SECRET_FROM）。
 * 2026-11-28 夜 ユーザー「翌日開いた人だけが見れる秘密のホームに変更しよう」。
 * 上から：お礼の表紙 → （発表していれば）夢中アワード・（受け付けていれば）アンケート → 白いバンダナ（押すと色が付く）→ あの日のきろく → 当日のページへ。
 * 白いバンダナは共通グッズ。掲示「白いバンダナに、こめた思い」の「同じ白から、それぞれの色へ。」につなげた
 * v0.32.0（2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」）：
 * 表紙の小物と札を押せる → 白紙の演出（8 つ＋ひみつの 1 つ）→ 白いバンダナの楽器 → 白紙のキャンバス → 夢中いろみくじ → あの日のきろく → ひみつのノート → 当日のページ
 */
export function SecretHome({
  now,
  shopNames,
  deptCount,
  awardTitle,
  opening,
}: {
  now: number;
  shopNames: string[];
  deptCount: number;
  awardTitle: string;
  /** 開いたときに出す演出（出さないときは無し）。fromQr は館内の地図の QR から来たとき、gift は送られたリンク（?hs=）から来たとき */
  opening?: { id: PatternId; fromQr: boolean; gift?: boolean; msg?: number };
}) {
  // 次の日（11/29）のうちは「きのうは」、その先は「11 月 28 日は」
  const when = now < DAY_END + 86_400_000 ? "きのうは" : "11 月 28 日は";
  const hours = Math.round((CLOSE_AT - OPEN_AT) / 3_600_000);
  // v0.32.1：あの日（11/28）から何日たったか（日本時間の日づけで数える）
  const days = Math.max(1, Math.floor((now - DAY_START) / 86_400_000));
  const daysText = days === 7 ? "あの日から 1 週間" : days === 30 ? "あの日から 1 か月" : days === 365 ? "あの日から 1 年" : `あの日から ${days} 日`;
  // v0.38.0：12 月のまど（日本時間で 12 月のあいだだけ出す。手元はクッキー dev-now で時刻を変えて見る）
  const jst = new Date(now + 9 * 3_600_000);
  const adventYear = jst.getUTCMonth() === 11 ? jst.getUTCFullYear() : null;
  return (
    <>
      {/* v0.30.0：開いたときの演出「白紙のページに、新しい物語が奏でられる。」。v0.32.0：8 つの演出を、何回でも（白紙の演出の部屋から） */}
      {/* 知らせを先に置く（舞台が開いたときに送る知らせを、取りこぼさないように） */}
      <SecretToast />
      {/* v0.42.0：白紙のぬりえ（画面には出さない。このページを印刷すると、ページの代わりに 1 まい。かくれたしかけ） */}
      <SecretNurie />
      {/* v0.40.0：ページがくずれる（なにもない所をすばやく 10 回たたくと…。かくれたしかけ） */}
      <SecretKuzure />
      {/* v0.42.0：おるすばん（ほかのアプリ・タブへ行って、しばらくしてからもどると、しろが「おかえり！」。かくれたしかけ） */}
      <SecretRusuban />
      {/* v0.43.0：ぞろ目の時間・ゆらゆら（かくれたしかけ。ふだんは何も出さない） */}
      <SecretZorome />
      <SecretYurayura />
      <SecretStage auto={opening} />
      <section className="hs-hero" aria-labelledby="hs-title">
        {/* v0.33.0：空の飾り（昼・夕方・夜・季節で変わる。secret-sky.tsx） */}
        <SecretSky />
        {/* 小物は押すと動く（secret-toys.tsx） */}
        <SecretToys />
        <div className="hm-wrap hs-hero-in">
          <SecretBadge />
          <h1 id="hs-title" className="px-title hs-title">
            <span className="t1">エンカレ夢中万博</span>
            <span className="t2">ありがとう！</span>
          </h1>
          <p className="hs-when">
            <span aria-hidden="true">2026.11.28</span>
            <span className="sr-only">2026年11月28日</span>
            <span className="hm-dow">
              土<span className="sr-only">曜日</span>
            </span>
            <span className="hs-when-t">ぶじに終わりました</span>
            {/* 押すと、終わってからの時間が秒まで動く（secret-days.tsx） */}
            <DaysChip text={daysText} closeAt={CLOSE_AT} />
          </p>
          <div className="hs-letter">
            <p className="hs-letter-t">{when}、エンカレ夢中万博に来てくださり、ありがとうございました。</p>
            <p>このページは、終わった次の日から開いた人だけが見られる、ひみつのホームです。</p>
          </div>
        </div>
      </section>

      <SecretTop awardTitle={awardTitle} />

      {/* v0.34.0：遊び場のメニュー（それぞれの所へ飛ぶ） */}
      <SecretMenu advent={adventYear !== null} />

      {/* v0.41.0：大みそかのカウントダウン（12/31 の 23 時から元日の 0:30 まで。ふだんは何も出さない） */}
      <SecretNewYear />

      {/* v0.43.0：クリスマスのプレゼント（12/24・25 だけ。ふだんは何も出さない） */}
      <SecretXmas />

      {/* v0.39.0：しろをさがせ（毎日ちがう章のはしに「しろ」がかくれる。ここは、きょうのようすとヒントの札） */}
      <SecretHide />

      {/* v0.37.0：きょうのおねがい（毎日 3 つ。ぜんぶかなえると、夢中カプセルが +1 回） */}
      <SecretMission />

      {/* v0.38.0：12 月のまど（12/1〜25 に毎日 1 つ開く。開けると、ツリーにかざりが光る） */}
      {adventYear !== null && <SecretAdvent year={adventYear} />}

      {/* v0.32.0：白紙の演出の部屋（8 つの演出を、選んで・つづけて・何回でも） */}
      <SecretTheater />

      {/* v0.34.0：白紙のメッセージカード（ことばと演出を選んで、リンクで送る） */}
      <SecretCard />

      {/* v0.43.0：しろのおきがえ（夢中コインで 買って 着せる） */}
      <SecretCloset />

      {/* v0.44.0：しろのおへや（夢中コインで 家具を買って かざる） */}
      <SecretRoom />

      {/* 白いバンダナ（押すと、それぞれの色に） */}
      <section className="hm-sec hs-band" aria-labelledby="hs-band-h">
        <div className="hm-wrap hs-band-in">
          <h2 id="hs-band-h" className="hm-h2 px-title hs-band-h">
            同じ白から、
            <wbr />
            それぞれの色へ。
          </h2>
          <p>
            <span className="keep">共通グッズの白いバンダナには、</span>
            <span className="keep">「スタートは、みんな同じ白から」</span>
            <span className="keep">という思いをこめました。</span>
          </p>
          <Bandanas />
          {/* 「「夢中」｜は、」と切れないよう、まとまりごとに折る */}
          <p>
            <span className="keep">同じ白から始まった</span>
            <span className="keep">一人ひとりの「夢中」は、</span>
            <span className="keep">どんな色になりましたか？</span>
          </p>
        </div>
      </section>

      {/* v0.40.0：しろのぼうけん（えらんで進むおはなし。おわりは 8 つ＋ひみつ） */}
      <SecretStory />

      {/* v0.34.0：オルゴールをつくる（8 色のマスで曲を作る） */}
      <SecretMusicBox />

      {/* v0.35.0：夢中リズム（落ちてくる音に合わせて押す） */}
      <SecretRhythm />

      {/* v0.38.0：夢中ジャンプ（走って、8 色の絵の具を集める） */}
      <SecretJump />

      {/* v0.43.0：5 びょうチャレンジ（いろいろな ミニゲームを つぎつぎに） */}
      <SecretMicro />

      {/* v0.40.0：紙ずもう（とんとんたたいて、紙のおすもうさんを動かす。1 人でも 2 人でも） */}
      <SecretSumo />

      {/* v0.42.0：だるまさんがころんだ（しろがふり向くあいだは止まる。1 人でも 2 人でも） */}
      <SecretDaruma />

      {/* v0.43.0：あっちむいてホイ（じゃんけんのあと、指さす方を向かないように） */}
      <SecretHoi />

      {/* v0.32.0：白紙のキャンバス（押すと絵の具が落ちてにじむ）・夢中いろみくじ */}
      <SecretPaint />
      {/* v0.39.0：あの日のフォトフレーム（自分の写真に、ふちとドット絵のシールをつけて保存。写真はどこにも送らない） */}
      <SecretFrame />
      {/* v0.40.0：白紙ふくわらい（目かくしで、しろの顔に目・まゆ・はな・くちをおく） */}
      <SecretFuku />
      {/* v0.42.0：白紙きりえ（折って、切って、ひらく） */}
      <SecretKirie />
      <SecretMikuji />

      {/* v0.36.0：夢中カプセル（1 日 3 回。当日のドット絵を集める） */}
      <SecretCapsule />

      {/* v0.34.0：ドット絵あわせ（絵合わせのゲーム） */}
      <SecretMatch />

      {/* v0.41.0：まちがいさがし（ドット絵の 2 まいを見くらべる） */}
      <SecretMachigai />

      {/* v0.41.0：夢中万博クイズ（あの日のことを、サイトに載っていることから） */}
      <SecretQuiz />

      {/* v0.42.0：夢中万博すごろく（あの日の会場をめぐる。1〜4 人＋しろ） */}
      <SecretSugoroku />

      {/* v0.44.0：白紙リバーシ（しろと 対戦。3 つの強さ） */}
      <SecretReversi />

      {/* あの日のきろく */}
      <section className="hm-sec hs-rec" aria-labelledby="hs-rec-h">
        <div className="hm-wrap">
          <h2 id="hs-rec-h" className="hm-h2 px-title">
            あの日のきろく
          </h2>
          <ul className="hs-stats">
            <li>
              <CountUp to={shopNames.length} />
              <span>お店・出し物</span>
            </li>
            <li>
              <CountUp to={deptCount} />
              <span>部門</span>
            </li>
            <li>
              <CountUp to={hours} />
              <span>
                時間<small>{EVENT.hours}</small>
              </span>
            </li>
          </ul>
        </div>
      </section>

      {/* 流れる帯：あの日のお店・出し物（2 回流れたら止まる。押したり、指・マウスをのせたりしたら止まる） */}
      {shopNames.length > 0 && (
        <div className="hm-marquee" aria-hidden="true">
          <div className="hm-track">
            {[...shopNames, ...shopNames].map((t, i) => (
              <span key={i}>
                {t}
                <b>◆</b>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* v0.38.0：ひみつの放送局（チャイム・お知らせ・BGM。あの日の放送局を、押して遊べる放送卓に） */}
      <SecretRadio />

      {/* v0.33.0：みんなの数（このページで、みんなが見た演出・落としたしずく…の合計） */}
      <SecretTogether />

      {/* v0.41.0：未来へのタイムカプセル（決まったことばを選んでうめる。1 週間後・1 か月後・1 周年の日にひらく） */}
      <SecretTimeCapsule />

      {/* v0.44.0：しろの花だん（毎日 水をやって 花を咲かせ、押し花に） */}
      <SecretGarden />

      {/* v0.32.0：ひみつのノート（見つけたひみつ。15 こで 9 つ目の演出が開く） */}
      <SecretNotebook />

      {/* 当日のページ（そのまま見られる） */}
      <section className="hm-sec hm-sec--alt" aria-labelledby="hs-pages-h">
        <div className="hm-wrap">
          <h2 id="hs-pages-h" className="hm-h2 px-title">
            あの日のページ
          </h2>
          <p className="hm-lead">お店・出し物やマップは、当日のまま見られます。</p>
          <div className="hm-doors">
            <Link href="/shops" className="hm-door tone-green">
              <Sprite name="cube" size={40} />
              <span className="hm-door-t">お店・出し物</span>
              <span className="hm-door-s">メニュー・当日の流れ・お店の思い</span>
            </Link>
            <Link href="/map" className="hm-door tone-blue">
              <Sprite name="controller" size={44} />
              <span className="hm-door-t">マップ</span>
              <span className="hm-door-s">どこで何をしていたか（外・知育館の各階）</span>
            </Link>
            <a href={EVENT.instagram} target="_blank" rel="noopener noreferrer" className="hm-door tone-purple">
              <Sprite name="camera" size={44} />
              <span className="hm-door-t">Instagram</span>
              <span className="hm-door-s">エンカレッジコースの Instagram（別の画面で開きます）</span>
            </a>
            {/* v0.28.0：このサイトの更新の記録（万博とは別の見た目のページ） */}
            <Link href="/history" className="hm-door tone-orange">
              <Sprite name="paint" size={44} />
              <span className="hm-door-t">サイトのあゆみ</span>
              <span className="hm-door-s">このサイトの更新の記録と、当日のアクセスの数字</span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
