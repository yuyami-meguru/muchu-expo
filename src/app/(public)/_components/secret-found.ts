/*
 * ひみつのノート（ひみつのホームの「見つけたひみつ」）の一覧。見つけたかどうかは、その端末のブラウザにだけ残す（secret-store.ts）。
 * 2026-11-30 ユーザー「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」
 * → 何度も来て遊べるように、見つけると増えていくノートにした。UNLOCK_AT こ見つけると、9 つ目の演出（ありがとう）が開く
 */

// 説明の中の「数と単位」のあいだは、折り返さない空白（\u00a0）にしてある（「30｜しずく」と切れないように）
export type SecretDef = {
  id: string;
  name: string;
  /** どうすれば見つかるか（見つける前に出す）。hidden は、見つけるまで名前も「？？？」 */
  hint: string;
  hidden?: boolean;
};

export const SECRETS = [
  { id: "first", name: "はじめての白紙", hint: "演出を見る" },
  { id: "full", name: "さいごまで", hint: "演出を、とちゅうで止めずに、最後まで見る" },
  { id: "skip", name: "せっかち", hint: "演出を、とちゅうで押して止める" },
  { id: "all8", name: "8 つの白紙", hint: "8\u00a0つの演出を、ぜんぶ見る" },
  { id: "marathon", name: "白紙のマラソン", hint: "［8\u00a0つつづけて見る］を、止めずに最後まで" },
  { id: "sound", name: "音が鳴った", hint: "音を出して、演出を見る" },
  { id: "dye", name: "それぞれの色へ", hint: "白いバンダナを、8\u00a0枚とも染める" },
  { id: "notes8", name: "8 つの音", hint: "音を出して、バンダナを 8\u00a0枚とも鳴らす" },
  { id: "up", name: "ドレミファソラシド", hint: "バンダナを、ある順番で鳴らすと…？", hidden: true },
  { id: "down", name: "ドシラソファミレド", hint: "その反対の順番も…？", hidden: true },
  { id: "compose", name: "作曲家", hint: "バンダナで 6\u00a0こ以上の音を録音して、聞く" },
  { id: "gift", name: "届いたメロディ", hint: "だれかから送られたメロディのリンクを開いて、聞く" },
  { id: "paint", name: "白紙の画家", hint: "白紙のキャンバスに、30\u00a0しずく落とす" },
  { id: "save", name: "作品の保存", hint: "キャンバスの絵を保存する" },
  { id: "mikuji", name: "夢中いろみくじ", hint: "みくじを引く" },
  { id: "mikuji8", name: "8 色そろった", hint: "みくじで、8\u00a0色ぜんぶを出す" },
  { id: "toys", name: "小物あそび", hint: "いちばん上の小物を、ぜんぶ押す" },
  { id: "badge", name: "ひみつのひみつ", hint: "いちばん上の札を、何回も押すと…？", hidden: true },
  { id: "copy8", name: "まねっこ名人", hint: "まねっこメロディで、8\u00a0こまで続ける" },
  { id: "jam", name: "いっしょに奏でる", hint: "［いっしょに奏でる］で、演出に合わせて 20\u00a0回押す" },
  { id: "sky", name: "空のひみつ", hint: "いちばん上の空（お日さま・お月さま・雪だるまなど）を押す" },
  { id: "typing", name: "ひみつのことば", hint: "パソコンのキーボードで、ある 5 文字を打つと…？", hidden: true },
  { id: "music", name: "オルゴール職人", hint: "オルゴールに 8\u00a0こ以上の音をならべて、鳴らす" },
  { id: "rhythm", name: "リズム名人", hint: "夢中リズムで、30\u00a0コンボ" },
  { id: "mysong", name: "自分の曲で", hint: "オルゴールで作った曲で、夢中リズムをさいごまで" },
  // v0.38.0（2026-12-01 ユーザー「8 周目も足す」）：夢中ジャンプ・ひみつの放送局
  { id: "jump", name: "ジャンプ名人", hint: "夢中ジャンプで、100 点" },
  { id: "capsule", name: "夢中カプセル", hint: "夢中カプセルを引く" },
  { id: "zukan", name: "ずかん半分", hint: "夢中カプセルのずかんを、半分そろえる" },
  { id: "mission", name: "きょうのおねがい", hint: "きょうのおねがいを、3 つともかなえる" },
  { id: "match", name: "ドット絵あわせ", hint: "ドット絵あわせを、ぜんぶそろえる" },
  { id: "card", name: "白紙のカード", hint: "白紙のメッセージカードを送る（届いたカードを開いても）" },
  { id: "onair", name: "放送のおやくそく", hint: "ひみつの放送局で、ある順番に流すと…？", hidden: true },
  // v0.39.0（2026-12-01 ユーザー「9 周目も足す」）：しろをさがせ・あの日のフォトフレーム・おまけの演出
  { id: "hide", name: "しろ、見つけた", hint: "ページのどこかにかくれている「しろ」を見つける" },
  { id: "frame", name: "思い出のフレーム", hint: "あの日のフォトフレームで、画像を保存する" },
  { id: "extra", name: "おまけの白紙", hint: "おまけの演出を、ぜんぶ見る" },
  // v0.40.0（2026-12-01 ユーザー「10 周目も足す」）：紙ずもう・しろのぼうけん・白紙ふくわらい・ページがくずれる
  { id: "sumo", name: "よこづな", hint: "紙ずもうで、いちばん強い相手に勝つ" },
  { id: "story", name: "8 つのおわり", hint: "しろのぼうけんで、おわりを 8\u00a0つ ぜんぶ見る" },
  { id: "story9", name: "まっしろのおわり", hint: "しろのぼうけんの、ひみつのおわり…？", hidden: true },
  { id: "fuku", name: "ふくわらい名人", hint: "白紙ふくわらいで、目かくしのまま 80\u00a0点以上" },
  { id: "kuzure", name: "ページがくずれた", hint: "なにもない所を、すばやく 10\u00a0回たたくと…？", hidden: true },
  // v0.41.0（2026-12-01 ユーザー「11 周目も足す」）：夢中万博クイズ・まちがいさがし・未来へのタイムカプセル
  { id: "quiz", name: "あの日マスター", hint: "夢中万博クイズで、10\u00a0問ぜんぶ正解" },
  { id: "machigai", name: "まちがいさがし名人", hint: "まちがいさがしを、5\u00a0つぜんぶクリア" },
  { id: "tcap", name: "未来への白紙", hint: "未来へのタイムカプセルを、うめる" },
  // v0.42.0（2026-12-02 ユーザー「12 周目も足す」＝「進めていいよ」）：だるまさんがころんだ・白紙きりえ・夢中万博すごろく・おるすばん・白紙のぬりえ
  { id: "daruma", name: "だるまさん名人", hint: "だるまさんがころんだで、「むずかしい」の しろにタッチ" },
  { id: "kirie", name: "きりえ職人", hint: "白紙きりえを、4\u00a0つの折り方で ぜんぶひらく" },
  { id: "sugoroku", name: "すごろくの 1 番", hint: "夢中万博すごろくで、1\u00a0番にゴールする" },
  { id: "rusuban", name: "おるすばん", hint: "このページを開いたまま、しばらく ほかのことをして もどると…？", hidden: true },
  { id: "nurie", name: "白紙のぬりえ", hint: "このページを、紙に印刷しようとすると…？", hidden: true },
  // v0.43.0（2026-12-02 ユーザー「13 周目も足す」）：しろのおきがえ・5 びょうチャレンジ・あっちむいてホイ・ぞろ目・ゆらゆら
  { id: "closet", name: "おしゃれなしろ", hint: "しろのおきがえで、3\u00a0つ 同時に 着せる" },
  { id: "micro", name: "5 秒の名人", hint: "5 びょうチャレンジで、30\u00a0点" },
  { id: "hoi", name: "あっちむいて名人", hint: "あっちむいてホイで、しろに 3\u00a0回つづけて 勝つ" },
  { id: "zorome", name: "ぞろ目の時間", hint: "時計の数字が、ぜんぶ同じときに 開くと…？", hidden: true },
  { id: "yurayura", name: "ゆらゆら", hint: "画面を、すばやく 上下に 8\u00a0回 動かすと…？", hidden: true },
  // v0.44.0（2026-12-03 ユーザー「14 周目も足す」）：白紙リバーシ・しろのおへや・しろの花だん
  { id: "reversi", name: "リバーシ名人", hint: "白紙リバーシの「つよい」に 勝つ" },
  { id: "room", name: "じぶんのへや", hint: "しろのおへやに、5\u00a0つ かざる" },
  { id: "garden", name: "花だんの達人", hint: "しろの花だんで、花を 3\u00a0つ 咲かせる" },
  { id: "clover", name: "四つ葉のクローバー", hint: "花だんに 水を やっていると、たまに…？", hidden: true },
  // v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：しろのおでかけ・紙だまゴルフ・いろかさね・白紙ロジック・行事の日・かくれたしかけ 4 つ
  { id: "odekake", name: "旅する しろ", hint: "しろのおでかけで、絵はがきを 8\u00a0まい あつめる" },
  { id: "golf", name: "ホールインワン", hint: "紙だまゴルフで、1\u00a0打で カップに 入れる" },
  { id: "kasane", name: "8 色の かさね", hint: "いろかさねで、ピンクの 紙を つくる" },
  { id: "logic", name: "ロジックの達人", hint: "白紙ロジックを、10\u00a0まい とく" },
  { id: "gyoji", name: "行事の日", hint: "お正月や 節分など、行事の日に 来る" },
  { id: "yuka", name: "ページの下の しろ", hint: "いちばん下まで 行って、もっと 下へ 行こうとすると…？", hidden: true },
  { id: "copy", name: "コピーしろ", hint: "このページの ことばを、コピーすると…？", hidden: true },
  { id: "yoko", name: "くるん", hint: "スマホを 横向きに すると…？（パソコンは、まどの 形を 変えると）", hidden: true },
  { id: "denpa", name: "でんぱが ない！", hint: "ネットが 切れて、また つながると…？", hidden: true },
  // v0.46.0（2026-12-05 ユーザー「16 周目も足す」）：しろのつりぼり・紙つみタワー・パラパラ工房・しろのなぞとき・かくれたしかけ 2 つ
  { id: "tsuri", name: "つり名人", hint: "しろのつりぼりで、金色の さかなを つる" },
  { id: "tower", name: "てんじょうまで", hint: "紙つみタワーで、30\u00a0だん つむ" },
  { id: "anime", name: "アニメ作家", hint: "パラパラ工房で、8\u00a0まいの アニメを つくって 見る" },
  { id: "nazo", name: "なぞときマスター", hint: "しろのなぞときを、さいごまで とく" },
  { id: "zoom", name: "ルーペ", hint: "画面を 大きく（指で ひろげたり、拡大したり）すると…？", hidden: true },
  { id: "yoru", name: "よるの しろ", hint: "画面を ダークモードに 切りかえると…？", hidden: true },
  // v0.47.0（2026-12-05 ユーザー「17 周目も足す」）：ドレミ あてっこ・白紙ピンボール・白紙めいろ・しろと しりとり
  { id: "oto", name: "ぜったい音感？", hint: "ドレミ あてっこで、10\u00a0もん つづけて あてる" },
  { id: "pinball", name: "ピンボール名人", hint: "白紙ピンボールで、8\u00a0色の バンパーを ぜんぶ 光らせる" },
  { id: "meiro", name: "めいろの たつじん", hint: "白紙めいろの、いちばん 大きい めいろを ゴールまで" },
  { id: "shiritori", name: "しりとり名人", hint: "しろと しりとりで、20\u00a0回 つづける" },
  // v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）：しろの クレープやさん・紙けんだま・紙ひこうき・白紙ごま・白紙せんろ・しろと かるた
  { id: "crepe", name: "クレープ名人", hint: "しろの クレープやさんで、1\u00a0日の お客さん 8\u00a0人を みんな にっこりに" },
  { id: "kendama", name: "けんだま名人", hint: "紙けんだまで、8\u00a0つの わざを ぜんぶ きめる" },
  { id: "hikouki", name: "そらの さんぽ", hint: "紙ひこうきで、1\u00a0回の ひこうで 8\u00a0色の わを ぜんぶ くぐる" },
  { id: "koma", name: "白に もどる こま", hint: "白紙ごまに 8\u00a0色 ぜんぶ ぬって まわす" },
  { id: "senro", name: "しろの うんてんし", hint: "白紙せんろの、さいごの えきまで" },
  { id: "karuta", name: "かるた名人", hint: "しろと かるたで、「つよい」しろに かつ" },
  // v0.48.0：かくれたしかけ 3 つ（満月は secret-sky.tsx、ふたご・ひとやすみは secret-shikake48.tsx）
  { id: "mangetsu", name: "まんげつの よる", hint: "まんまるの お月さまの 夜に 来ると…？", hidden: true },
  { id: "futago", name: "ふたごの しろ", hint: "このページを、もう 1\u00a0つ ひらくと…？", hidden: true },
  { id: "yasumi", name: "ひとやすみ", hint: "このページで、ながい あいだ あそんでいると…？", hidden: true },
  // v0.49.0（2026-12-08 ユーザー「19 周目も足す」）：白紙だこ・はねつき・おはじき・おせちの じゅうばこ・タングラム・ねんがじょう
  { id: "tako", name: "くもの うえの たこ", hint: "白紙だこを、くもの うえまで あげる" },
  { id: "hane", name: "はねつき名人", hint: "しろと はねつきで、30\u00a0回 つづける" },
  { id: "ohajiki", name: "おはじき名人", hint: "しろと おはじきで、「つよい」しろに かつ" },
  { id: "osechi", name: "おせち名人", hint: "おせちの じゅうばこを、さいごまで つめる" },
  { id: "tangram", name: "かたちの たつじん", hint: "白紙タングラムの、さいごの かたちまで" },
  { id: "nenga", name: "ねんがじょう できた！", hint: "しろの ねんがじょうを、画像で 保存する" },
  // v0.49.0：かくれたしかけ 2 つ（メニューは secret-menu.tsx、3 回めは secret-shikake49.tsx）
  { id: "menuwave", name: "メニューの なみ", hint: "メニューの しぼりこみを、ひだりから じゅんばんに ぜんぶ おすと…？", hidden: true },
  { id: "sankai", name: "きょう 3\u00a0回め", hint: "おなじ 日に、なんども 来ると…？", hidden: true },
  // v0.50.0（2026-12-10 ユーザー「20 周目も足す」）：まねっこ ドレミ・もちつき・だるまおとし・ひとふで・どこかな？・ゆきだるま
  { id: "manekko", name: "ドレミの まねっこ名人", hint: "まねっこ ドレミで、12\u00a0こ つづけて まねする" },
  { id: "mochi", name: "もちつき名人", hint: "しろと もちつきで、30\u00a0回 つづけて うまく つく" },
  { id: "otoshi", name: "だるまおとし名人", hint: "白紙だるまおとしで、だるまさんを たおさずに ぜんぶ とばす" },
  { id: "hitofude", name: "ひとふでの たつじん", hint: "白紙ひとふでの、さいごの もんだいまで" },
  { id: "dokoka", name: "さがしもの名人", hint: "どこかな？の 絵を、ぜんぶ さがしきる" },
  { id: "yukidaruma", name: "大きな ゆきだるま", hint: "しろの ゆきだるまを、しろの 3\u00a0ばいより 大きく つくる" },
  // v0.50.0：かくれたしかけ（ロケット しろ＝secret-shikake50.tsx）と、ぜんぶの章を見に行く（secret-shikake50.tsx）
  { id: "roket", name: "ロケット しろ", hint: "いちばん 下から、いっきに いちばん 上へ もどると…？", hidden: true },
  { id: "zenbu", name: "ぜんぶ まわった", hint: "遊び場の 章を、ぜんぶ 見に行く" },
  // v0.51.0（2026-12-14 ユーザー「21 周目も足す」）：かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケー
  { id: "kakizome", name: "かきぞめ名人", hint: "白紙かきぞめで、はなまるを 8\u00a0こ もらう" },
  { id: "origami", name: "おりがみ名人", hint: "白紙おりがみで、ぜんぶの かたちを おる" },
  { id: "present", name: "よぞらの はいたつ", hint: "しろの プレゼントくばりで、1\u00a0回で 30\u00a0こ とどける" },
  { id: "korokoro", name: "ころころの たつじん", hint: "白紙ころころの、さいごの コースまで" },
  { id: "gassho", name: "りんしょう", hint: "しろの がっしょうだんで、りんしょうを さいごまで きく" },
  { id: "hockey", name: "ホッケー名人", hint: "しろと ホッケーで、「つよい」しろに かつ" },
  // v0.51.0：しかけ（100 m の さんぽ・8 の 日＝secret-shikake51.tsx、かくれんぼ名人＝secret-hide.tsx）
  { id: "kyori", name: "100\u00a0m の さんぽ", hint: "このページを、ぜんぶで 100\u00a0m ぶん スクロールする" },
  { id: "hachi", name: "8 の 日", hint: "8 の つく 日に 来ると…？" },
  { id: "kakurenbo", name: "かくれんぼ名人", hint: "かくれている しろを、ちがう日に 5\u00a0回 見つける" },
  { id: "days3", name: "また来たよ", hint: "ちがう日に 3\u00a0回、このページに来る" },
  { id: "qr", name: "館内の地図から", hint: "パンフや館内の地図の QR から開く" },
  { id: "early", name: "早起き", hint: "朝 5\u00a0時から 7\u00a0時のあいだに開く" },
] as const satisfies readonly SecretDef[];

export type SecretId = (typeof SECRETS)[number]["id"];

/**
 * 称号（v0.36.0。2026-11-30 ユーザー「6 周目も足す」）：見つけたひみつの数で変わる。from こ以上でその称号
 * （全部見つけた人だけが「夢中万博マスター」。15 こは 9 つ目の演出が開く数と同じ）
 */
export const TITLES: { from: number; name: string }[] = [
  { from: 0, name: "白紙のたまご" },
  { from: 1, name: "白紙の見習い" },
  { from: 5, name: "色さがしの旅人" },
  { from: 10, name: "夢中の探検家" },
  { from: 15, name: "にじいろの名人" },
  { from: 22, name: "ひみつの達人" },
];
/** n こ見つけた人の称号と、次の称号（全部見つけたら「夢中万博マスター」・次は無し） */
export function titleOf(n: number, total: number): { name: string; next?: { name: string; need: number } } {
  if (n >= total) return { name: "夢中万博マスター" };
  let i = 0;
  for (let k = 0; k < TITLES.length; k++) if (n >= TITLES[k].from) i = k;
  const nx = TITLES[i + 1];
  return { name: TITLES[i].name, next: nx ? { name: nx.name, need: nx.from - n } : { name: "夢中万博マスター", need: total - n } };
}

/** いくつ見つけると、9 つ目の演出が開くか */
export const UNLOCK_AT = 15;
export const SECRET_TOTAL = SECRETS.length;
export const secretOf = (id: SecretId) => SECRETS.find((s) => s.id === id);
