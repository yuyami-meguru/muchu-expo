import Link from "next/link";
import { Sprite } from "@/components/pixel/sprites";
import { CLOSE_AT, DAY_END, OPEN_AT } from "@/lib/ops";
import { EVENT } from "@/lib/venue";
import type { NyPreviewId } from "@/lib/oshogatsu";
import { NyProvider } from "./oshogatsu-core";
import { NyDanaSlot, NyHero, NyHeroText, NyPanelSlot, NyPreviewBar } from "./oshogatsu-parts";
import type { PatternId } from "./opening/meta";
import { SecretAdvent } from "./secret-advent";
import { SecretCalm } from "./secret-calm";
import { SecretCard } from "./secret-card";
import { CountUp } from "./secret-count";
import { SecretGyoji } from "./secret-gyoji";
import { SecretHide } from "./secret-hide";
import { DaysChip } from "./secret-days";
import { SecretKuzure } from "./secret-kuzure";
import { Later, LaterBoss, LaterLeave } from "./secret-later";
import { SecretMenu } from "./secret-menu";
import { SecretMission } from "./secret-mission";
import { SecretNewYear } from "./secret-newyear";
import { SecretNotebook } from "./secret-notebook";
import { SecretNurie } from "./secret-nurie";
import { SecretStage } from "./secret-opening";
import { Bandanas, SecretTop } from "./secret-parts";
import { SecretRusuban } from "./secret-rusuban";
import { SecretShikake } from "./secret-shikake";
import { SecretShikake48 } from "./secret-shikake48";
import { SecretShikake49 } from "./secret-shikake49";
import { SecretShikake50 } from "./secret-shikake50";
import { SecretShikake51 } from "./secret-shikake51";
import { SecretShikake52 } from "./secret-shikake52";
import { SecretShikake53 } from "./secret-shikake53";
import { SecretTheater } from "./secret-theater";
import { SecretSky } from "./secret-sky";
import { SecretToast } from "./secret-toast";
import { SecretTogether } from "./secret-together";
import { SecretBadge, SecretToys } from "./secret-toys";
import { SecretXmas } from "./secret-xmas";
import { SecretYuka } from "./secret-yuka";
import { SecretYurayura } from "./secret-yurayura";
import { SecretZorome } from "./secret-zorome";
import "../secret.css";

/** 開いたときに出す演出（出さないときは無し）。fromQr は館内の地図の QR から来たとき、gift は送られたリンク（?hs=）から来たとき。ny は お正月に はじめて 開いた とき（その 年。見本は "try"） */
export type HomeOpening = { id: PatternId; fromQr: boolean; gift?: boolean; msg?: number; ny?: number | "try" };

/*
 * v0.45.0：下のほうの章（遊び）は、あとから組み立てる（secret-later.tsx）。はじめの HTML は見出しと説明だけ。
 * v0.44.0 では、章ごとに別のファイル（チャンク）に分けて、サーバーでは全部描いていた（章が増えて、組み立てと配置が重くなった）
 */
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
  ny,
}: {
  now: number;
  shopNames: string[];
  deptCount: number;
  awardTitle: string;
  opening?: HomeOpening;
  /** v0.54.0：お正月モード（日本時間の 日づけ・見本・かざりを しまって いるか） */
  ny: { day: string; preview: NyPreviewId | null; off: boolean };
}) {
  // 次の日（11/29）のうちは「きのうは」、その先は「11 月 28 日は」
  const when = now < DAY_END + 86_400_000 ? "きのうは" : "11 月 28 日は";
  const hours = Math.round((CLOSE_AT - OPEN_AT) / 3_600_000);
  // v0.38.0：12 月のまど（日本時間で 12 月のあいだだけ出す。手元はクッキー dev-now で時刻を変えて見る）
  const jst = new Date(now + 9 * 3_600_000);
  const adventYear = jst.getUTCMonth() === 11 ? jst.getUTCFullYear() : null;
  return (
    <NyProvider serverDay={ny.day} preview={ny.preview} serverOff={ny.off}>
      {/* v0.54.0：お正月モードの 見本の 帯（/?oshogatsu=…の ときだけ） */}
      <NyPreviewBar />
      {/* v0.52.0：ほかの ページへ 移る とき、見ていた所を 残す（いちばん 前に 置く＝章が 外れる 前に 呼ばれる） */}
      <LaterLeave />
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
      {/* v0.45.0：コピーしろ・くるん・でんぱが ない！・ページの下の しろ（かくれたしかけ。ふだんは何も出さない） */}
      <SecretShikake />
      {/* v0.48.0：ふたごの しろ・ひとやすみ（かくれたしかけ。ふだんは何も出さない。満月は secret-sky.tsx） */}
      <SecretShikake48 />
      {/* v0.49.0：きょう 3 回め（かくれたしかけ。メニューの なみは secret-menu.tsx） */}
      <SecretShikake49 />
      {/* v0.50.0：ロケット しろ（かくれたしかけ）・ぜんぶ まわった（章を ぜんぶ 見に行く） */}
      <SecretShikake50 />
      {/* v0.51.0：100 m の さんぽ・8 の 日（しかけ。かくれんぼ名人は secret-hide.tsx） */}
      <SecretShikake51 />
      {/* v0.52.0：まいにちの しろ・おうちの しろ・しろの おんどく（かくれたしかけ） */}
      <SecretShikake52 />
      {/* v0.53.0：まいごの しろ・おおきな しろ（かくれたしかけ。にらめっこは ゲームの ページ） */}
      <SecretShikake53 />
      <SecretYuka />
      <SecretStage auto={opening} />
      {/* v0.54.0：お正月（1/1〜7）だけ、字が「あけまして おめでとう！」に かわる（oshogatsu-parts.tsx） */}
      <NyHero>
        {/* v0.33.0：空の飾り（昼・夕方・夜・季節で変わる。secret-sky.tsx） */}
        <SecretSky />
        {/* 小物は押すと動く（secret-toys.tsx） */}
        <SecretToys />
        <div className="hm-wrap hs-hero-in">
          <SecretBadge />
          {/* 押すと、終わってからの時間が秒まで動く（secret-days.tsx） */}
          <NyHeroText chip={<DaysChip closeAt={CLOSE_AT} />}>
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
            <DaysChip closeAt={CLOSE_AT} />
          </p>
          <div className="hs-letter">
            <p className="hs-letter-t">{when}、エンカレ夢中万博に来てくださり、ありがとうございました。</p>
            <p>このページは、終わった次の日から開いた人だけが見られる、ひみつのホームです。</p>
          </div>
          </NyHeroText>
        </div>
      </NyHero>
      {/* v0.54.0：お正月の かざりだな（12/27〜1/7。白い 紙の かざりに 色を つける） */}
      <NyDanaSlot />

      <SecretTop awardTitle={awardTitle} />

      {/* v0.54.0：お正月の したく・大みそか・おとしだま・鏡びらきの 札 */}
      <NyPanelSlot />

      {/* v0.34.0：遊び場のメニュー（それぞれの所へ飛ぶ） */}
      <SecretMenu advent={adventYear !== null} />

      {/* v0.41.0：大みそかのカウントダウン（12/31 の 23 時から元日の 0:30 まで。ふだんは何も出さない） */}
      <SecretNewYear />

      {/* v0.43.0：クリスマスのプレゼント（12/24・25 だけ。ふだんは何も出さない） */}
      <SecretXmas />

      {/* v0.45.0：行事の日（お正月・節分・七夕…の日だけ札。ふだんは「つぎの 行事」の 1 行） */}
      <SecretGyoji />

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
      <Later id="hs-kc" />

      {/* v0.44.0：しろのおへや（夢中コインで 家具を買って かざる） */}
      <Later id="hs-ro" />

      {/* v0.52.0：しろの おおそうじ（おもちゃを おして、おなじ 色の はこへ。しろの へやを かたづける） */}
      <Later id="hs-ok" />

      {/* v0.45.0：しろのおでかけ（おべんとうを持って おでかけ。しばらくすると、絵はがきを持って帰ってくる） */}
      <Later id="hs-od" />

      {/* v0.53.0：しろの でんしゃ うんてん（レバーで 走らせて、えきの 線に ぴったり とまる） */}
      <Later id="hs-un" />

      {/* v0.48.0：しろの クレープやさん（お客さんの ちゅうもんどおりに、クレープを つくる） */}
      <Later id="hs-cr" />

      {/* v0.50.0：しろの ゆきだるま（ゆきだまを ころがして つみ、かざる） */}
      <Later id="hs-yd" />

      {/* v0.52.0：しろの スケート（こおりの うえを すべって、ほしを あつめる。こおりに 絵も かける） */}
      <Later id="hs-sk" />

      {/* v0.51.0：しろの プレゼントくばり（そりから プレゼントを おとして、えんとつに とどける） */}
      <Later id="hs-pr" />

      {/* v0.46.0：しろのつりぼり（紙の さかなを つる。8 色の さかなの ずかん） */}
      <Later id="hs-fs" />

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
      <Later id="hs-st" />

      {/* v0.34.0：オルゴールをつくる（8 色のマスで曲を作る） */}
      <Later id="hs-mb" />

      {/* v0.35.0：夢中リズム（落ちてくる音に合わせて押す） */}
      <Later id="hs-rh" />

      {/* v0.47.0：ドレミ あてっこ（鳴った音の色をあてる） */}
      <Later id="hs-oa" />

      {/* v0.50.0：まねっこ ドレミ（しろが ならした 音を、おなじ じゅんに まねする） */}
      <Later id="hs-mn" />

      {/* v0.50.0：しろと もちつき（リズムに あわせて つく。しろが かえす） */}
      <Later id="hs-mo" />

      {/* v0.54.0：じょやの かね（木を ひいて はなすと、ゴーン。もやもやが 色に かわる） */}
      <Later id="hs-jk" />

      {/* v0.51.0：しろの がっしょうだん（8 色の なかまが うたう。りんしょうも） */}
      <Later id="hs-gs" />

      {/* v0.52.0：しろの コップけんばん（コップの 水の 量で 音を あわせて、えんそうする） */}
      <Later id="hs-kb" />

      {/* v0.38.0：夢中ジャンプ（走って、8 色の絵の具を集める） */}
      <Later id="hs-jp" />

      {/* v0.43.0：5 びょうチャレンジ（いろいろな ミニゲームを つぎつぎに） */}
      <Later id="hs-mg" />

      {/* v0.40.0：紙ずもう（とんとんたたいて、紙のおすもうさんを動かす。1 人でも 2 人でも） */}
      <Later id="hs-sm" />

      {/* v0.51.0：しろと ホッケー（パックを はじいて、しろの ゴールに いれる。ふたりでも） */}
      <Later id="hs-hy" />

      {/* v0.49.0：しろと おはじき（はじいて、おなじ 色に あてる。しろと こうたい） */}
      <Later id="hs-oh" />

      {/* v0.42.0：だるまさんがころんだ（しろがふり向くあいだは止まる。1 人でも 2 人でも） */}
      <Later id="hs-dr" />

      {/* v0.50.0：白紙だるまおとし（だるまさんを たおさずに、下の 色の だんを とばす） */}
      <Later id="hs-do" />

      {/* v0.43.0：あっちむいてホイ（じゃんけんのあと、指さす方を向かないように） */}
      <Later id="hs-ah" />

      {/* v0.48.0：紙けんだま（ふって のせる。8 つの わざ） */}
      <Later id="hs-kd" />

      {/* v0.53.0：もぐもぐ もぐら（かおを だした もぐらに おいもを あげる） */}
      <Later id="hs-mr" />

      {/* v0.49.0：しろと はねつき（はねを うちかえす。まけると ほっぺに 色の まる） */}
      <Later id="hs-hn" />

      {/* v0.45.0：紙だまゴルフ（くしゃっと丸めた紙の玉で、9 ホール） */}
      <Later id="hs-pg" />

      {/* v0.46.0：紙つみタワー（ゆれる紙を落として、高くつむ） */}
      <Later id="hs-tw" />

      {/* v0.47.0：白紙ピンボール（紙の玉をはじいて、8 色のバンパー） */}
      <Later id="hs-pb" />

      {/* v0.48.0：とべ！紙ひこうき（なげて、風にのって、8 色の わを くぐる） */}
      <Later id="hs-hk" />

      {/* v0.52.0：白紙たけとんぼ（てのひらで まわして とばし、おちてきたら うけとめる） */}
      <Later id="hs-tb" />

      {/* v0.49.0：白紙だこ（ぬって、あげる。風に のって 空 たかく） */}
      <Later id="hs-tk" />

      {/* v0.32.0：白紙のキャンバス（押すと絵の具が落ちてにじむ）・夢中いろみくじ */}
      <Later id="hs-paint" />
      {/* v0.39.0：あの日のフォトフレーム（自分の写真に、ふちとドット絵のシールをつけて保存。写真はどこにも送らない） */}
      <Later id="hs-fr" />

      {/* v0.49.0：しろの ねんがじょう（スタンプと 色で つくって、画像で 保存。印刷して 出せる） */}
      <Later id="hs-ng" />

      {/* v0.51.0：白紙かきぞめ（ふでと すみで、白い 紙に 字を 書く。お手本も） */}
      <Later id="hs-kg" />

      {/* v0.52.0：白紙はんこ（けしゴムを ほって はんこを つくり、おす。おすと 左右が はんたい） */}
      <Later id="hs-hc" />
      {/* v0.40.0：白紙ふくわらい（目かくしで、しろの顔に目・まゆ・はな・くちをおく） */}
      <Later id="hs-fk" />
      {/* v0.42.0：白紙きりえ（折って、切って、ひらく） */}
      <Later id="hs-kr" />

      {/* v0.51.0：白紙おりがみ（おる 線に そって 白い 紙を おり、かたちを つくる） */}
      <Later id="hs-og" />

      {/* v0.46.0：パラパラ工房（1 まいずつ絵をかいて、うごくアニメに） */}
      <Later id="hs-pp" />

      {/* v0.48.0：白紙ごま（色を ぬって まわす。まわすと 色が まざって 見える） */}
      <Later id="hs-gm" />

      {/* v0.53.0：白紙まんげきょう（色の 紙を いれて、まわして 見る） */}
      <Later id="hs-my" />

      {/* v0.54.0：しろと はつもうで（とりい・手水・おさいせん・すず・二礼二拍手一礼・えま） */}
      <Later id="hs-hm" />
      <Later id="hs-mk" />

      {/* v0.36.0：夢中カプセル（1 日 3 回。当日のドット絵を集める） */}
      <Later id="hs-cp" />

      {/* v0.34.0：ドット絵あわせ（絵合わせのゲーム） */}
      <Later id="hs-mt" />

      {/* v0.45.0：いろかさね（同じ色の紙を重ねて、次の色へ） */}
      <Later id="hs-ks" />

      {/* v0.52.0：しろの だんごや（だんごを うつして、くしを 1 本ずつ 1 色に そろえる） */}
      <Later id="hs-dg" />

      {/* v0.41.0：まちがいさがし（ドット絵の 2 まいを見くらべる） */}
      <Later id="hs-mc" />

      {/* v0.50.0：どこかな？（にぎやかな 絵の なかから、さがしものを 見つける） */}
      <Later id="hs-dk" />

      {/* v0.45.0：白紙ロジック（数字のヒントで、白紙のマスをぬると、絵が出てくる） */}
      <Later id="hs-lg" />

      {/* v0.49.0：白紙タングラム（7 まいの 紙を ならべて、かげと おなじ かたちに） */}
      <Later id="hs-tn" />

      {/* v0.53.0：しろの かげえ（宙に うかぶ 紙の かけらを まわして、かげを 絵に する） */}
      <Later id="hs-ke" />

      {/* v0.47.0：白紙めいろ（しろを出口まで。8 色のしずく） */}
      <Later id="hs-mz" />

      {/* v0.53.0：ねこが ねてるよ（数字を ヒントに、ねこを おこさずに ゆきを どかす） */}
      <Later id="hs-nk" />

      {/* v0.50.0：白紙ひとふで（えんぴつを はなさずに、ぜんぶの 線を 1 回ずつ なぞる） */}
      <Later id="hs-hf" />

      {/* v0.48.0：白紙せんろ（せんろを まわして つなぎ、でんしゃを えきまで） */}
      <Later id="hs-sn" />

      {/* v0.51.0：白紙ころころ（紙の さかみちを おいて、玉を ゴールへ。すずが なる） */}
      <Later id="hs-ko" />

      {/* v0.49.0：おせちの じゅうばこ（かたちの ちがう ごちそうを、すきまなく つめる パズル） */}
      <Later id="hs-os" />

      {/* v0.41.0：夢中万博クイズ（あの日のことを、サイトに載っていることから） */}
      <Later id="hs-qz" />

      {/* v0.42.0：夢中万博すごろく（あの日の会場をめぐる。1〜4 人＋しろ） */}
      <Later id="hs-sg" />

      {/* v0.44.0：白紙リバーシ（しろと 対戦。3 つの強さ） */}
      <Later id="hs-rv" />

      {/* v0.46.0：しろのなぞとき（8 つのなぞと、さいごのなぞ） */}
      <Later id="hs-nz" />

      {/* v0.53.0：しろの てじな（心を あてる てじなと、たねあかし） */}
      <Later id="hs-tj" />

      {/* v0.47.0：しろと しりとり（絵の札で） */}
      <Later id="hs-sr" />

      {/* v0.48.0：しろと かるた（しろが よむ ふだを、しろより はやく とる） */}
      <Later id="hs-kt" />

      {/* あの日のきろく */}
      <section className="hm-sec hs-rec" aria-labelledby="hs-rec-h">
        <div className="hm-wrap">
          <h2 id="hs-rec-h" className="hm-h2 px-title">
            あの日の
            <wbr />
            きろく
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
      <Later id="hs-bc" />

      {/* v0.33.0：みんなの数（このページで、みんなが見た演出・落としたしずく…の合計） */}
      <SecretTogether />

      {/* v0.41.0：未来へのタイムカプセル（決まったことばを選んでうめる。1 週間後・1 か月後・1 周年の日にひらく） */}
      <Later id="hs-tc" />

      {/* v0.44.0：しろの花だん（毎日 水をやって 花を咲かせ、押し花に） */}
      <Later id="hs-gd" />

      {/* v0.32.0：ひみつのノート（見つけたひみつ。15 こで 9 つ目の演出が開く） */}
      <SecretNotebook />

      {/* 当日のページ（そのまま見られる） */}
      <section className="hm-sec hm-sec--alt" aria-labelledby="hs-pages-h">
        <div className="hm-wrap">
          <h2 id="hs-pages-h" className="hm-h2 px-title">
            あの日のページ
          </h2>
          <p className="hm-lead">お店・出し物やマップは、当日のまま見られます。</p>
          <div className="hm-doors hm-doors--3">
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
            {/* v0.28.0：このサイトの更新の記録（万博とは別の見た目のページ） */}
            <Link href="/history" className="hm-door tone-orange">
              <Sprite name="paint" size={44} />
              <span className="hm-door-t">サイトのあゆみ</span>
              <span className="hm-door-s">このサイトの更新の記録と、当日のアクセスの数字</span>
            </Link>
          </div>
        </div>
      </section>

      {/* v0.45.0：下のほうの章を、近づいたとき・手が空いたときに組み立てる段取り（画面には何も出さない。章よりあとに置く） */}
      <LaterBoss />
      {/* v0.45.0：見えていない章の、くり返す動きを止めておく */}
      <SecretCalm />
    </NyProvider>
  );
}
