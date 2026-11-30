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
  { id: "match", name: "ドット絵あわせ", hint: "ドット絵あわせを、ぜんぶそろえる" },
  { id: "card", name: "白紙のカード", hint: "白紙のメッセージカードを送る（届いたカードを開いても）" },
  { id: "days3", name: "また来たよ", hint: "ちがう日に 3\u00a0回、このページに来る" },
  { id: "qr", name: "館内の地図から", hint: "パンフや館内の地図の QR から開く" },
  { id: "early", name: "早起き", hint: "朝 5\u00a0時から 7\u00a0時のあいだに開く" },
] as const satisfies readonly SecretDef[];

export type SecretId = (typeof SECRETS)[number]["id"];

/** いくつ見つけると、9 つ目の演出が開くか */
export const UNLOCK_AT = 15;
export const SECRET_TOTAL = SECRETS.length;
export const secretOf = (id: SecretId) => SECRETS.find((s) => s.id === id);
