/*
 * しろと しりとり（secret-shiritori.tsx）の ことばと 絵・しりとりの 決まり・札の くばり方。v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
 * - ことばは 167 こ（「ん」で おわる わなの ことば 21 こを ふくむ）。子どもが 知っている ものだけ（どうぶつ・たべもの・もの・しぜん・のりもの）。
 *   人の 名前・お店や 商品の 名前・こわい もの・ぶきは 入れない。どの 字で おわっても、つづく ことばが ある（check.mjs で 確かめる）
 * - 絵は 16 × 16 マス（1 文字 1 マス。行は / で区切る。色の字は sprites.tsx の PAL）。作り方と 一覧の 絵は .work/agent-shiritori/（pics/*.mjs → node gen.mjs）
 * - このファイルは ほかを 読みこまない（node で そのまま 読んで 確かめられるように：.work/agent-shiritori/check.mjs）
 *
 * しりとりの 決まり（tailOf・fits）
 * 1. まえの ことばの おわりの 字から はじまる ことばを つなぐ
 * 2. 小さい「ゃ ゅ ょ ぁ ぃ ぅ ぇ ぉ っ ゎ」で おわる ことばは、大きい 字に する（でんしゃ → や・きんぎょ → よ）
 * 3. 「ー」で おわる ことばは、のばした 音（その まえの 字の 母音）から（ぎたー → あ・くっきー → い・かれー → え・よーよー → お）
 * 4. てんてん（゛）・まる（゜）は、つけても とっても いい（かば → は・ば・ぱ。ぶた → た・だ）
 * 5. 「ん」で おわる ことばを えらぶと まけ。同じ ことばは 2 回 つかわない
 *
 * 札の くばり方（deal）：あなたの 番は 4 まい。つながる 札は 1〜2 まい（「ん」で おわらない）。のこりは まちがい：
 *   はじめの 字が つながる けど「ん」で おわる わな（6 わり くらい）と、はじめの 字が ちがう 札（にている 字・おわりに その字が ある・まえの ことばの 字 から はじまる ものを えらびやすく）
 *   つづいた かずが SAFE_UNTIL より 少ないうちは、つながる 札は しろが つづけられる ものだけ（はやく おわらないように）
 * しろの 番（shiroPick）：つながる ことばの うち、あなたの つぎの 札が 1 まいは のこる もの（わざと「ん」では まけない。SAFE_UNTIL までは、
 *   その つぎに しろが また つづけられる かも 見る）。
 *   おもしろい ことば（f）を ときどき えらぶ。TIRED_FROM から あとは、だんだん「こまった…」で まけやすくなる。言える ことばが なければ「こまった…」
 */

export type Cat = "animal" | "food" | "thing" | "nature" | "ride" | "start";
/** k：よみ（ひらがな）・c：なかま・p：絵・s：しろの ひとこと・f：しろが すきな おもしろい ことば */
export type Word = { readonly k: string; readonly c: Cat; readonly p: string; readonly s?: string; readonly f?: 1 };

// <words>（.work/agent-shiritori/gen.mjs が 書く。絵は 16 行 × 16 マス、行は / で区切る）
/** はじめの ことば */
export const START: Word = { k: "しりとり", c: "start", p: "................/.kkkkkkkk......./.kwwwwwwk.r...../.kwwwwwwk..rr.../.kllllllk..rr.../.kwwwwwkkkkkkkk./.klllllkyyyyyyk./.kwwwwwkyyyyyyk./.kllllwkOOOOOOk./.kwwwwwkyyyyyyk./.kkkkkkkOOOOOOk./.......kyyyyyyk./.......kOOOOyyk./.......kyyyyyyk./.......kkkkkkkk./................" };
/** ことば 167 こ（「ん」で おわる わなの ことばも ふくむ）。なかま：animal どうぶつ・food たべもの・thing もの・nature しぜん・ride のりもの */
export const WORDS: readonly Word[] = [
  { k: "いぬ", c: "animal", s: "わん わん！", p: "................/................/................/......kkkk....../..k.kktTTtkk.k../..kkkttttttkkk../.kTTkttttttkTTk./.kTTktkttktkTTk./.kTTktkttktkTTk./.kTTkttkkttkTTk./.kTTkkkkkkkkTTk./.kTTkkwkkwkkTTk./..kkkkwwwwkkkk../..k..kkkhkk..k../................/................" },
  { k: "ねこ", c: "animal", s: "にゃーん。", p: "................/................/..k.........kk../..kkk......kok../..khokkkkkkohk../..khhoOOOOohhk../..kkoooOOoookk../..kooooooooook../..kooooooooook../..kookooookook../..kookooookook../kkkoooohhooookkk/.k.kookookook.k./k...kookkook...k/.....kkkkkk...../................" },
  { k: "うさぎ", c: "animal", s: "ぴょん ぴょん！", p: "....kk....kk..../....kwk..kwk..../...kwhk..khwk.../...kwhk..khwk.../...kwhk..khwk.../...kwhk..khwk.../....kwkkkkwk..../....kkwwwwkk..../...kwwwwwwwwk.../..kwwwwwwwwwwk../..kwwkwwwwkwwk../..kwwkwwwwkwwk../..khwwwhhwwwhk../...kwwwkkwwwk.../....kkwwwwkk..../......kkkk......" },
  { k: "ぞう", c: "animal", s: "ぱおーん！", p: "................/................/......kkkk....../..kkkkmmmmkkkk../.kllkmmmmmmkllk./klllkmmmmmmklllk/kllkmmkmmkmmkllk/kllkmmmmmmmmkllk/klllkmmmmmmklllk/klllkmkkkkmklllk/.kllwkkmmkkwllk./..kkw.kmmk.wkk../....k.kmmk.k..../......kmmk....../......kmmk....../......kkkk......" },
  { k: "きりん", c: "animal", p: "........k..k..../.......kOkkOkk../.......kyyykyk../.......kyyyyyk../.......kkkkkOO../.......kyO....../.......kyk....../.......Oyk....../.......kyk....../.kkkkkkkOk....../.kOyyyyyyk....../.kyyyOyyOk....../.kkOkkkkkk....../.kk.....kk....../.kk.....kk....../.kk.....kk......" },
  { k: "らいおん", c: "animal", p: ".......kO......./....kkkookkk..../...kOoooooooO.../..kooooooooook../.kOookkkkkkoook./.kookyyyyyykooO./.kookyyyyyykook./kookyykyykyykook/kOokyyyyyyyykook/.kokyyykkyyykoO./.kookywkkwykook./.kookkkwwkkkook./..kOookkkkoooO../...kooooooook.../....kOkookkO..../.......kO......." },
  { k: "ぱんだ", c: "animal", s: "ささ、たべる？", p: "................/..kkk......kkk../.kdddk....kdddk./.kdddkkkkkkdddk./.kdkkwwwwwwkkdk./..kwwwwwwwwwwk../..kwddwwwwddwk../.kwwddwwwwddwwk./.kwddwdwwdwddwk./.kwwddwwwwddwwk./.kwwddwwwwddwwk./..kwwwwkkwwwwk../..kwwwkwwkwwwk../...kkwwkkwwkk.../.....kkkkkk...../................" },
  { k: "さる", c: "animal", s: "うきー！", p: "................/................/.....kkkkkk...../....kTTTTTTk..../...kTTTTTTTTk.../..kTTttttttTTk../.kkTttttttttTkk./ktkTttkttkttTktk/kttkttttttttkttk/ktkTTttttttTTktk/.kkTtttTTtttTkk./...kttttttttk.../....ktkkkktk..../.....kttttk...../................/................" },
  { k: "ごりら", c: "animal", s: "うほ うほ！ むねを どんどん。", f: 1, p: "....kkkkkkkk..../..kkddddddddkk../.kddddddddddddk./kddddmmmmmmddddk/kdddmmmmmmmmdddk/kddkkkkkkkkkkddk/kdmmwkmmmmkwmmdk/kdmmmmmmmmmmmmdk/kdmmmmkkkkmmmmdk/kdmmmkmkkmkmmmdk/kddmmmmmmmmmmddk/kddmkkkkkkkkmddk/.kddmmmmmmmmddk./..kddddddddddk../...kkkddddkkk.../.....kkkkkk....." },
  { k: "かば", c: "animal", s: "おくちが おおきいでしょ。", f: 1, p: "................/...kk......kk.../..kmmkkkkkkmmk../...kkmmmmmmkk.../...kmwmmmmwmk.../...kmkmmmmkmk.../..kmmmmmmmmmmk../...kmmmmmmmmk.../...kkkkkkkkkk.../..kmmmmmmmmmmk../.kmmmkmmmmkmmmk./.kmmmmmmmmmmmmk./.kkkkkkkkkkkkkk./..khwhhhhhhwmk../...kkkkkkkkkk.../................" },
  { k: "くま", c: "animal", s: "がおー…じゃなくて、こんにちは！", p: "................/..kkk......kkk../.kTTTk....kTTTk./.kTtTkkkkkkTtTk./.kTtkTTTTTTktTk./..kkTTTTTTTTkk../..kTTTTTTTTTTk../.kTTTTTTTTTTTTk./.kTTTkTTTTkTTTk./.kTTTTkkkkTTTTk./.kTTTktkktkTTTk./..kTTkttttkTTk../..kkTktkktkTkk../....kTkkkkTk..../.....kkkkkk...../................" },
  { k: "うし", c: "animal", s: "もーう。", p: "................/................/......kkkk....../.k..kkwwdddd..k./.kkkdwwwddddkkk./...kwwwwddddk.../.kkwwwwwddddwkk./kwkwwwwwwwwwwkwk/.kkkwkwwwwkwkkk./...kwkkkkkkwk.../....khhhhhhk..../...khhhhhhhhk.../...khkhhhhkhk.../...khhhhhhhhk.../....kkkkkkkk..../................" },
  { k: "ぶた", c: "animal", s: "ぶー ぶー。", f: 1, p: "................/..k..........k../..kk.kkkkkk.kk../..kkkhhhhhhkkk../..khhhhhhhhhhk../..khhhhhhhhhhk../.khhkhhhhhhkhhk./.khhkhhhhhhkhhk./.khhhhkkkkhhhhk./.khhhkhhhhkhhhk./.khhkhkhhkhkhhk./..khhkkhhkkhhk../..khhhkkkkhhhk../...kkhhhhhhkk.../.....kkkkkk...../................" },
  { k: "やぎ", c: "animal", s: "めえ〜。", p: "................/...kk......kk.../...kk.kkkk.kk.../...kmkwwwwkk..../....kwwwwwwk..../kkk.kwwwwwwk.kkk/kwwkwwwwwwwwkwwk/kkkkwwkwwkwwkkkk/...kwwwwwwwwk.../....kwwwwwwk..../....kwwhhwwk..../.....kkkkkk...../......kllk....../.......kk......./.......kk......./................" },
  { k: "にわとり", c: "animal", s: "こけこっこー！", p: "................/....rrr........./...rrrr........./...kwwk.......kk/..kwwwwk.....kwk/..kwwkwk.kk..kwk/.oowwwwkkwwkkwwk/.okwwwwkwwwwkwwk/...rwwkwwwwwkkkk/...rrkwwwwwwwwk./.....kwwwwllwwk./.....kwwwwwllwk./.....kwwwwwwwwk./......kkkwwkkk../........kkkk..../........o..o...." },
  { k: "ひよこ", c: "animal", s: "ぴよ ぴよ。", p: "................/................/.....kkkk......./....kyyyyk....../....kyyyyk....../...kyykyyyk...../...kkyyyykykk.../...kkyyyykyyyk../...kykkkkyyyyk../...kyyyyyOOyyk../...kyyyyyyOOyk../...kyyyyyyyyyk../...kyyyyyyyyyk../....kkyyyyykk.../......kkkkk...../.......o..o....." },
  { k: "あひる", c: "animal", s: "があ があ。", p: "................/................/...kkkk........./...kwwk........./..kwkwwk......../kkkwwwwk......../kkkkwwk.......kk/...kwwkkkkkkk.kk/....wwwwwwwwwkkk/....kwwwwwwwwwk./...kwwwwwlllwwwk/....kwwwwwlwwwk./.....kwwwwwwwk../......kkkkkkk.../.ssssssssssssss./................" },
  { k: "ぺんぎん", c: "animal", p: "................/......kkkk....../.....kddddk...../.....kddddk...../....kdwddwdk..../....kkdoodkk..../...kdkddddkdk.../...kdkkkkkkdk.../...kdkwwwwkdk.../..kkkwwwwwwkkk../...kkwwwwwwkk.../...kkwwwwwwkk.../...kdkwwwwkdk.../....kkwwwwkk..../.....kkkkkk...../.....ookkoo....." },
  { k: "いるか", c: "animal", s: "きゅー きゅー！", p: "................/................/.........k....../........kk....../........kk.....k/....kkkkkkkk..kk/..kksssssssskksk/..ksksssssssskk./..kssssssssssksk/..kkwwkksssskkkk/....kkkkwwkk...k/................/................/................/................/................" },
  { k: "くじら", c: "animal", s: "しおを ぷしゅー！", p: "................/...s...s......../....s.s........./.....s........../.....s........../...............k/...kkkkkkkk...kk/..kbbbbbbbbk.kk./.kbbbbbbbbbbkbk./kbbwkbbbbbbbkbk./kbbbbbbbbbbbbkk./.kkkkkkkkkbbk.kk/.wwwwwwwwbbk...k/.wwwwwwwwkk...../................/................" },
  { k: "たこ", c: "animal", s: "くね くね〜。", f: 1, p: "................/.....kkkkkk...../...kkrrrrrrkk.../..krrrrrrrrrrk../..krwwrrrrrrrk../.krrwrrrrrrrrrk./.krrrrrrrrrrrrk./.krrkkrrrrkkrrk./.krrkkrrrrkkrrk./.krrrrrkkrrrrrk./..krrrkrrkrrrk../.krrkrrkkrrkrrk./krrkkrkrrkrkkrrk/krk.krk..krk.krk/kk..kk....kk..kk/................" },
  { k: "かに", c: "animal", s: "ちょき ちょき。", p: "................/................/................/.k..k......k..k./krrrk......krrrk/.krrk.w..w.krrk./..kk..kkkk..kk../..k.kkrrrrkkk.../...krrrrrrrrk.../..krrrrrrrrrrk../..krrrrrrrrrrk../...krrrrrrrrk.../..k.kkkrrkkk.k../.k.....kk.....k./...k........k.../................" },
  { k: "かめ", c: "animal", s: "のんびり いこう。", p: ".......kk......./......kkkk....../......kggk....../...k.kkkkkk.k.../..kgkGGGGGGkgk../..kkGgGGGGgGkk../...kGggGGggGk.../...kGGGggGGGk.../...kGGggggGGk.../...kGGggggGGk.../...kGgGggGgGk.../..kkGggGGggGkk../..kgkGGGGGGkgk../..kkkkkGGkkkkk../.......kk......./................" },
  { k: "かえる", c: "animal", s: "けろ けろ。", p: "................/................/...kkk....kkk.../..kgwgk..kgwgk../..kwkwk..kwkwk../..kgkkkkkkkkgk../...kggggggggk.../..kggggggggggk../.kggggggggggggk./.kggggggggggggk./.kggggggggggggk./.khgggggggggghk./..kgkggggggkgk../...kgkkkkkkgk.../....kkkkkkkk..../................" },
  { k: "ちょうちょ", c: "animal", s: "ひらひら〜。", p: ".....k....k...../..kkkkk..kkkkk../.kyyyyk..kyyyyk./kyyyyyykkyyyyyyk/kyyryyykkyyyryyk/kyyyyyykkyyyyyyk/kyyyyyykkyyyyyyk/.kyyyykkkkyyyyk./..kkkk.kk.kkkk../..kkokkkkkkokk../..koookkkkoook../.koorookkoorook./..koookkkkoook../..kkokkkkkkokk../....k......k..../................" },
  { k: "とんぼ", c: "animal", s: "すいー すいー。", p: "................/......kkkk....../....k.kwwk.k..../.kkkskkbbkkskkk./kssssskkkksssssk/.kkkskkkkkkskkk./..kkkkkBkkkkkk../.kssssskksssssk./.kssssskksssssk./..kkkkkkBkkkkk../.......kk......./.......kk......./.......Bk......./.......kk......./.......kk......./.......kk......." },
  { k: "きつね", c: "animal", s: "こん こん。", p: "................/.k............k./.kkk........kkk./.kdok......kodk./.kodoooooooodok./..kooooooooook../.kkooooooooookk./..kooooooooook../..kwwkooookwwk../...kwwwoowwwk.../....kwwoowwk..../.....kwoowk...../......kook....../......kook....../.......kk......./................" },
  { k: "たぬき", c: "animal", s: "ぽん ぽこ ぽん！", p: "................/................/...kk......kk.../..kTTk....kTTk../..kTtkkkkkktTk../..kttttttttttk../.kttddttttddttk./.ktdwkdttdkwdtk./.ktdddwwwwdddtk./.kttttwwwwttttk./..kttwwkkwwttk../..kttwwwwwwttk../...kkttwwttkk.../.....kkkkkk...../................/................" },
  { k: "りす", c: "animal", s: "どんぐり、どこかな？", p: "...........kk.../...k......kOOk../...kk....kOOOOk./...kkk...kOOoOk./..kkookkkOOoooOk/..kooookkOOoooOk/.kookoookOOoooOk/.kkooookkOOoooOk/..kkookkkOOoooOk/..TTTkwookOoooOk/..ktkwwwokOoook./..ktkwwwookooOk./...kkwwwokkOOk../....kwwwok.kk.../.....kwkk......./.....k...k......" },
  { k: "ふくろう", c: "animal", s: "ほー ほー。", p: "................/..k.........kk../..kk...kk..kTk../..kTkkkTTkkkTk../..kkkkkTTkkkkk../..kkwwwkkwwwkk../..kkwkwkkwkwkk../..kkwkwkkwkwkk../.kTkkkkkkkkkkTk./.kTTTTTkkTTTTTk./..kTTTTTTTTTTk../..kTTttttttTTk../..kTTtTttTtTTk../...kTttTtttTk.../....kkkTTkkk..../.......kk......." },
  { k: "こあら", c: "animal", s: "ゆーかり、すき。", p: "................/................/................/.kkkk..kk..kkkk./kmmmmkkmmkkmmmmk/kmllkmmmmmmkllmk/kmlkmmmmmmmmklmk/.kkkmmmmmmmmkkk./..kmmkmkkmkmmk../..kmmmmmkmmmmk../...kmmmkkmmmk.../...kmmmkkmmmk.../....kmmmmmmk..../.....kkmmkk...../.......kk......./................" },
  { k: "らくだ", c: "animal", s: "こぶが ふたつ！", p: "................/............kkkk/............ktkk/....kk...k..kttk/...kttk.ktkkttk./...kttykttyttk../...ktttttttttk../.kkttttttttttk../.ktttttttttttk../.kttttttttttk.../.kttkkkkkktkk.../..kk......k...../..kk......k...../..kk......k...../..kk......k...../..kk......k....." },
  { k: "しまうま", c: "animal", s: "しま しま！", p: "..k..........k../..kk........kk../..kwk.kkkk.kwk../..kwdkddddkdwk../...kwwwddwwwk.../...kdddwwdddk.../..kwkwwwwwwkwk../..kwwwddddwwwk../...kwwwwwwwwk.../...kddwwwwddk.../....kwwddwwk..../....kwwwwwwk..../...kddddddddk.../...kdkddddkdk.../...kddddddddk.../....kkkkkkkk...." },
  { k: "きんぎょ", c: "animal", s: "ひらひら すいすい。", p: "................/................/.......k......../......kk......../.....kkkk.....k./...kkrrrrkk..kk./...krrrrrrk.kok./..kwkrrrrrrkrrk./..krrrrrrrrkork./...krrrrork.krk./...kkrorrkk..ok./.....kkkko....k./................/................/................/................" },
  { k: "さかな", c: "animal", s: "ぴち ぴち！", p: "................/................/................/................/.....kkkk......k/..kkksssskkk..kk/.ksssssbsssskkk./.kswkssbsssskbk./.ksssssbsbsskbk./.ksssssbbsbskkk./..kkkssbsbkk..kk/.....kkkk......k/................/................/................/................" },
  { k: "わに", c: "animal", s: "がぶっ…しないよ！", f: 1, p: "................/................/................/................/.....kk........./....kgkk......../...kkggk......../.kkkkkkkkkkkkkk./.wgwgwkgGgGgGgG./kkkkkkgggggggggk/.kggggggggggggk./.kkkkkkkkkkkkkk./................/...gg......gg.../...kk......kk.../................" },
  { k: "えび", c: "animal", s: "ぴょーんと はねるよ。", p: "................/k..kkkkk......../.kkooooOkk....../..kokoooOOk...../..koooooOoOk..../...kkkkooooOk.../.......kkoooOk../.........koOoOk./.........kooooOk/.........koooOOk/........koooOOk./..kkk..kooooOk../.krrrkkooOOOk.../krrrrkooOOkk..../.krrrkkkkk....../..kkk..........." },
  { k: "しか", c: "animal", s: "せんべい、ちょうだい。", p: "...T........T.../.TTT........TTT./...TT......TT.../....T.kkkk.T..../.....wttttw...../.kkkkttttttkkkk./.kkkkttttttkkkk./...kttkttkttk.../....kttttttk..../....ktkkkktk..../.....kttttk...../.....kttttk...../.....ktkktk...../......kkkk....../................/................" },
  { k: "しろくま", c: "animal", s: "しろくま！ ぼくと おなじ しろ。", f: 1, p: "................/..kkk......kkk../.kwwwk....kwwwk./.kwlwkkkkkkwlwk./.kwlkwwwwwwklwk./..kkwwwwwwwwkk../..kwwwwwwwwwwk../.kwwwwwwwwwwwwk./.kwwwkwwwwkwwwk./.kwwwwkkkkwwwwk./.kwwwkwkkwkwwwk./..kwwkwwwwkwwk../..klwkwkkwkwlk../....kwkkkkwk..../.....kkkkkk...../................" },
  { k: "ひとで", c: "animal", p: "................/................/.......kk......./.......kk......./.......ky......./......kook....../.kkkkkooookkkkk./..kkooooyoookk../....kyoooooy..../.....kooyok...../.....kooook...../....koykkoyk..../....kok..kok..../....kk....kk..../...k........k.../................" },
  { k: "やどかり", c: "animal", s: "おうちを しょって おでかけ。", p: "................/..........kk..../........kwttk.../.......kwttttk../......ktttTTttk./......ktttttTtk./......kttTTtTtk./.k..k.kttTttTtk./krk.r.rtttTTttk./.kkkkkktttttttk./.kkrrrrktttttk../.krrrrrkkkttk.../..krrrkk..kk.T../...kkk......T.../..k.k.k........./................" },
  { k: "くらげ", c: "animal", s: "ふわ ふわ〜。", p: "................/.....kkkkkk...../...kksssssskk.../..ksswsssssssk../..kswssssssssk../.kssssssssssssk./.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./..kssssssssssk../...skssssssks.../...s.kskksk.s.../...s..s..s..s.../...s.s....s.s.../...s.s....s.s.../.....s....s...../.....s....s....." },
  { k: "ねずみ", c: "animal", s: "ちゅう ちゅう。", p: "................/................/..kkk......kkk../.kmhmk....kmhmk./.khhhk....khhhk./.khhhkkkkkkhhhk./.kmhkkmmmmkkhmk./..kkmmmmmmmmkk../...kmmmmmmmmk.../...kmmkmmkmmk.../...kmmmmmmmmk.../...kmmmmmmmmk.../kkkkmmmhhmmmkkkk/....kkmmmmkk..../......kkkk....../................" },
  { k: "りんご", c: "food", s: "しゃき しゃき！", p: "................/........T.kk..../........Tkggk.../........Tkkkk.../...kkkkkTkkkk.../..krrwrrrrrrrk../..krwrrrrrrrrk../.krrwrrrrrrrrrk./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./..krrrrrrrrrrk../..kkrrrkkrrrkk../....kkk..kkk..../................" },
  { k: "みかん", c: "food", p: "................/................/........kkkk..../......kGGkkk..../....kkooookk..../...kowoooOook.../..kowooooooook../.kooooooooooook./.kooooooooOoook./.kooooooooooook./.kooooooooooook./..koooOooooook../..kooooooooOok../...kkooooookk.../.....kkkkkk...../................" },
  { k: "ばなな", c: "food", s: "ばななは おやつに はいる？", p: "k..............k/kk............TT/kk............TT/Tk............k./TTk..........kk./.kyk........kyk./.kyyk......kyyk./.kyyyk....kyyyk./..kwyykkkkyyyk../..kywyyyyyyyyk../...kyyyyyyyyk.../....OyyyyyyO..../.....kOyyOk...../.......kk......./................/................" },
  { k: "いちご", c: "food", s: "あまずっぱい！", p: ".......GG......./.......kk......./....kkkggkkk..../....kkggggkk..../...kkrkkkkrkk.../..krrrrrrrrrrk../..kryrrrrrrryk../.krrrrrryrrrrrk./..krryrrrrryrk../..krrrrrrrrrrk../...krrrrrrrrk.../....kryrrryk..../.....krrrrk...../......kryk....../.......kk......./................" },
  { k: "めろん", c: "food", p: ".......kk......./.......kk......./.......kk......./.....lkklkl...../...kkgllglgkl.../..kgggllglglgk../..klglgglglggk../.kgglgglglggggk./.kglgllllglgggk./.klgggllggglggl./.kgggllglgggllk./..kgllgggllgll../..kglgggggglgk../...lkggggglkl.../.....kkkklk...../........l......." },
  { k: "すいか", c: "food", s: "たねは ぷっ！", p: "................/................/................/................/kkkkkkkkkkkkkkkk/kgrrrrrrrrrrrrgk/.kwrrrrrkrrrrwk./.kwrrkrrrrrkrwk./.kwrrrrrrrrrrwk./.kgwrrrrkrrrwgk./..kwrrkrrrkrwk../..kgwrrrrrrwgk../...kgwrrrrwgk.../....kgwwwwgk..../.....kkkkkk...../................" },
  { k: "ぶどう", c: "food", s: "ひと つぶ どうぞ。", p: "....kk..T......./..kkggkkT......./..kkkkk.T......./..kkk.kkkk.kkk../.kwppkkwpkkwppk./.kpppkppppkpppk./.kpppkkppkkpppk./..kkkkkkkkkkkk../...kpwpkkwppk.../...kpppkkpppk.../...kpppkkpppk.../....kkkkkkkk..../......kwpk....../.....kppppk...../......kppk....../.......kk......." },
  { k: "もも", c: "food", s: "ふわっと いい におい。", p: "................/................/..kkkkk..kkkkk../...kkkkkkkkkk.../....kkkhrkkk..../...khhhhrhhhk.../..khhhhhrhhhhk../..khhwhhhrhhhk../.khhwhhhhrhhhhk./.khhwhhhhrhhhhk./.khhhhhhhhhhhhk./.khhhhhhhhhhhhk./..khhhhhhhhhhk../...khhhhhhhhk.../....kkkkkkkk..../................" },
  { k: "とまと", c: "food", s: "まっか だね。", p: "................/........G......./........G......./......kkkk....../.....kggggk...../...kkgkkkkrgk.../..krrwrrrrrrrk../.krrwrrrrrrrrrk./.krrwrrrrrrrrrk./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./..krrrrrrrrrrk../...krrrrrrrrk.../....kkkkkkkk..../................" },
  { k: "にんじん", c: "food", p: "................/................/...........kkk../...........kkkk./..........k.kkk./..........k.kkk./.........kok..../........kook..../.......kOookk.../......kookk...../.....kOkkO....../....Ook........./...kkk........../..kk............/.k............../................" },
  { k: "なす", c: "food", s: "つやつや むらさき。", p: "................/.G............../..G.kk........../..kGggkk......../...kggkk......../..kpkkkkkkkkk.../..kppppppppppk../...kppppppppppk./...kppppppwwppk./....kpppppppwpk./....kpppppppppk./....kpppppppppk./.....kppppppppk./.....kkppppppk../.......kkkkkk.../................" },
  { k: "かぼちゃ", c: "food", s: "ほっくほく！", p: "................/................/.......kk......./.......kk......./...kkkkkkkkkk.../..kookooookook../.koookooookoook./.koyokooookoyok./kooykooooookyook/koookooooookoook/koookooooookoook/.koookooookoook./.koookooookoook./..kookooookook../...kkkkkkkkkk.../................" },
  { k: "だいこん", c: "food", p: "................/...kk......kk.../...kgk.kG.kgk.../....kgkgGkgk..../....kkkkGkkk..../.....kkkGkk...../.....kwwwwk...../.....kwwwwk...../.....kwlwwk...../.....kwwwwk...../.....kwwlwk...../.....kwwwwk...../......klwk....../......kwwk....../.......kk......./................" },
  { k: "ぴーまん", c: "food", p: "................/.......kk......./......kGk......./......kGk......./....kkkkkkkk..../...kggggggggk.../...kggggGgggk.../..kgwgggGggggk../..kgwgggGggggk../..kgwgggGggggk../..kgggggGggggk../..kgggggGggggk../...kggggGgggk.../...kggggGgggk.../....kkkgGkkk..../.......kk......." },
  { k: "とうもろこし", c: "food", s: "つぶ つぶ、いくつ あるかな？", p: "................/......kkkk....../.....kyyyyk...../.....kOyOyO...../.....kyyyyk...../....kyOyOyOk..../....kyyyyyyk..../....kyOyOyOk..../...kGyyyyyykG.../...kGyOyOyOkG.../...kGkyyyykgG.../..kggGOyOykGgk../..kggGyyyykGgk../..kggGkyOkgGgk../.kkkkGkkkkkGkkk./................" },
  { k: "きのこ", c: "food", s: "にょきっ！", p: "................/................/....kkkkkkkk..../...krrrrrwwrk.../..krwwrrrrrrrk../.krrwrrrrrrrrrk./.krrrrrwrrrwwrk./.krrrrrrrrrrrrk./krrrrrrrrrrrrrrk/kkkkkkkkkkkkkkkk/.....kwwwwk...../.....kwwwwk...../.....kwwwwk...../......kwwk....../......kkkk....../................" },
  { k: "おにぎり", c: "food", s: "のりは ぱりぱり？", p: "................/................/.......kk......./.....kkwwkk...../....kwwwwwwk..../...kwwwwwwwwk.../..kwwwwwwwwwwk../..kwwwwwwwwwwk../..kwwwwwwwwwwk../..kwwwwwwwwwwk../..kwwkkkkkkwwk../..kwwkddddkwwk../.kwwwkddddkwwwk./.kkkkkddddkkkkk./.....kddddk...../.....kkkkkk....." },
  { k: "すし", c: "food", s: "まぐろ、おいしい！", p: "................/................/................/................/.....kkkkkk...../..kkkrrrwrrkkk../.krrwrrrrwrrwrk./.krrrwrrrwrrrwk./.krrrrwrrrwrrrk./..kkrrrrrrrrkk../.kwwkkkkkkkkwwk./..klwwwwwwlwwk../..kwwwlwwwwwlk../...kkkkkkkkkk.../................/................" },
  { k: "ぱん", c: "food", p: "................/................/..kkkkk..kkkkk../.kttwwtkktwwttk./.kwwyywttwwwwwk./.kwwwwwttwwwwwk./.kwwwwwwwwwwwwk./.ktwwwwwwwwwwtk./.ktwwwwwwwwwwtk./.ktwwwwwwwwwwtk./.ktwwwwwwwwwwtk./.ktwwwwwwwwwwtk./.ktwwwwwwwwwwtk./.kttttttttttttk./.kkkkkkkkkkkkkk./................" },
  { k: "けーき", c: "food", s: "いちご、もらって いい？", p: "................/................/...kkgk..kkgk.../...kwrk..kwrk.../..krrrrkkrrrrk../...krrk..krrk.../...kkkk..kkkk.../.kkkkkkkkkkkkkk./.kwwwwwwwwwwwwk./.kwwwwwwwwwwwwk./.yyyyyyyyyyyyyy./.kwwwwwwwwwwwwk./.kwwwwwwwwwwwwk./.yyyyyyyyyyyyyy./.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk." },
  { k: "ぷりん", c: "food", p: "................/................/................/...kkkkkkkkkk.../...kTTTTTTTTk.../...kTTTTTTTTk.../...kyyyyyyyyk.../..kyyyyyyyyyyk../..kywyyyyyyyyk../..kywyyyyyyyyk../..kyyyyyyyyyyk../.kyyyyyyyyyyyyk./.kkkkkkkkkkkkkk./kkkkkkkkkkkkkkkk/kkkkkkkkkkkkkkkk/................" },
  { k: "たまご", c: "food", s: "ころころ…わらないでね。", p: "................/................/......kkkk....../....kkwwwwkk..../....kwlwwwwk..../...kwlwwwwwwk.../...kwlwwwwwwk.../...kwwwwwwwwk.../...kwwwwwwwwk.../...kwwwwwwwwk.../...kwwwwwwwwk.../...kwwwwwwwwk.../....kwwwwwwk..../....kwwwwwwk..../.....kkkkkk...../................" },
  { k: "みるく", c: "food", s: "ごく ごく！", p: ".....kkkkkk...../.....kbbbbk...../.....kkkkkk...../......kwwk....../......kwwk....../.....kwwwwk...../....klwwwwwk..../....kwwwwwwk..../...kwwwwwwwwk.../...klsssssssk.../...kssssssssk.../...kssssssssk.../...kwwwwwwwwk.../...kwwwwwwwwk.../...kwwwwwwwwk.../...kkkkkkkkkk..." },
  { k: "らーめん", c: "food", p: "................/......kkk......./......kdk......./......kdk......./..kkkkkdk.kkkk../..kwhwkdkkwyyk../..khwhkkkkkyyk../.kkkkkkkkkkkkkkk/kkkkkkkkkkkkkkkk/.krrrrrrrrrrrrk./.krwrrrwrrrwrrk./.krrrwrrrwrrrwk./..krrrrrrrrrrk../...krrrrrrrrk.../....kkkrrkkk..../.......kk......." },
  { k: "ぴざ", c: "food", s: "ちーず、のび〜る！", p: "................/.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./..kyyyyyyyyyyk../...kyyyyyryyk.../...kryryyrryk.../....krryyyyk..../....kyyyyyyk..../.....kyyyyrr..../.....kyyyyk...../......krrk....../......kyyk....../.......kk......./.......kk......./................/................" },
  { k: "はんばーがー", c: "food", s: "おおきな くちで ぱくっ！", p: "................/.....kkkkkk...../...kkttttwtkk.../..kttwtttttttk../.ktttttttttwttk./.kttwttwttttttk./.kkkkkkkkwkkwkk./.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./.yyyyyyyyyyyyyy./..kkkkkkkkkkkk../..kttttttttttk../..kkkkkkkkkkkk../................" },
  { k: "どーなつ", c: "food", s: "まんなかの あなから のぞいて みて。", p: "................/.....kkkkkk...../...kkhhhhhhkk.../..kthhbhyhhhtk../..khyhhhhhbhhk../.khhhhkkkkhhyhk./.khhhk....khhhk./.khbhk....khhbk./.khhhk....khhhk./.khhyk....khyhk./.kthhhkkkkhhhtk./..kthhhhhhhhtk../..ktttyhhhyttk../...kkttttttkk.../.....kkkkkk...../................" },
  { k: "あいす", c: "food", s: "つめたーい！", p: "................/.....kkkkkk...../....khwhhhhk..../...khwhhhhhhk.../..khhhhhhhhhhk../..khhhhhhhhhhk../...khhhhhhhhk.../...khhhhhhhhk.../....khhhhhhk..../....hkkkkkkh..../....kkthTtkk..../......kTTk....../......kttk....../.......kk......./.......kk......./................" },
  { k: "おもち", c: "food", s: "ぷくーっと ふくらんだ！", f: 1, p: "................/................/.......kg......./......kyok....../.....kooook...../......kook....../.....kkkkkk...../...kkwwwwwwkk.../...kwwwwwwwwk.../...kwwwwwwwwk.../...kkkkkkkkkk.../.kkwwwwwwwwwwkk./.kwwlwwwwwwwwwk./.kkwwwwwwwwlwkk./...kkkkkkkkkk.../..rrrrrrrrrrrr.." },
  { k: "くっきー", c: "food", s: "さくっ！", p: "................/.....kkkkkk...../....kttttttk..../..kktyttttttkk../..ktytttttTttk../.ktttTttttttttk./.kttttttttttTtk./.kttttttTtttttk./.kttTtttttttttk./.ktttttttttTttk./.kttttTtttttttk./..kttttttttttk../..kktttttTttkk../....kttttttk..../.....kkkkkk...../................" },
  { k: "さくらんぼ", c: "food", s: "ふたつ なかよし。", p: "................/.........kkkk.../........kggggk../.......GGkkkk.../.......G.G....../......G..G....../.....G....G...../.....G....G...../...kGk....kGk.../..krrrk..krrrk../.krwrrrkkrwrrrk./.krrrrrkkrrrrrk./.krrrrrkkrrrrrk./..krrrk..krrrk../...kkk....kkk.../................" },
  { k: "かれー", c: "food", s: "ちょっぴり からい！", p: "................/...l...........m/....l.l......mm./...l...l....m.../......l....m..../..........mm..../....kk........../..kkwwkkkk....../.kwwwwwwkkkkkk../.kwwwwwkOOOoOOk./kkwwwwkOOyOOOTkk/klkwwwkOOOOOyOkk/.klkkkkkkOoOOkk./.kkllllllkkkkkk./...kkkkkkkkkk.../................" },
  { k: "やきいも", c: "food", s: "ほかほか、あったか〜い。", p: "................/.......l......../...l....l..l..../....l..l....l.../...l.......l..../................/....kkkkkkk.k.../..kkpphpphkkyk../.kpphpppppkyyyk./kpppppppppkyoyk./kpppppppppkyyok./.kppppppppkyyyk./..kkppppppkkyk../....kkkkkkk.k.../................/................" },
  { k: "わたあめ", c: "food", s: "くもを たべてる みたい！", p: ".......kk......./.....kkhhkk...../....khhhhhhk..../....khwhhhhk..../..kkhhhhhhwhkk../.khhhwhhhhhhhhk./.khhhhhhhhhhhhk./.khhhhhhhhhhhhk./..kkkhhhhhhkkk../.....kkkkkk...../........t......./........t......./........t......./........t......./........t......./........t......." },
  { k: "ごはん", c: "food", p: "................/................/................/................/....kkkkklkk..../...kwlwwwwwwk.../..kwwwwlwwwlwk../.kkwwwwwwwwwwkk./.kkwwwwwwwwwwkk./.kbkkwwwwwwkkbk./.kbsbkkkkkkbbsk./..kbbbbbbbbbbk../...kbbsbbbsbk.../....kbbbbbbk..../.....kkkkkk...../................" },
  { k: "あめ", c: "food", s: "ころころ、あまーい。", p: "................/................/................/................/k.....kkwk....../kkk.kkrrrwkk.kk./khhkkwrrrrwkkhk./khhhkrwrrrwkhhk./khhhkrrwrrrwhhk./khhkkrrwrrrkkhk./kkk.kkrrwrkk.kk./k.....kkkw....../................/................/................/................" },
  { k: "めだまやき", c: "food", s: "あさごはんの おともだち。", p: "................/................/................/...kkkkkkkk...../..kwwwwwwwwk..../.kwwwwwwwwwwk.../.kwwwwkkkkwwwk../.kwwwkywyykwwk../.kwwwkyyyykwwwk./.kwwwkyyyykwwwk./..kwwwkkkkwwwwk./..kwwwwwwwwwwwk./...kkwwwwwwwwwk./.....kkkkkkkkk../................/................" },
  { k: "えんぴつ", c: "thing", s: "おえかき しよう！", p: "................/...........kk.../..........khhk../.........kklhhk./........kyyOlk../.......kyyOykl../......kyyOyk..../.....kyyOyk...../....kyyOyk....../...kyyOyk......./..kyyOyk......../..kkOyk........./..kkkk........../.ktkk.........../kkk............./kk.............." },
  { k: "けしごむ", c: "thing", s: "まちがえても だいじょうぶ。", p: "................/................/................/................/.......kkkkkk.../.kkkkkkkbbbbkkk./.kllwwwkbbbbkwk./.kwwwwwkwwwwwwk./.kwwwwwkbbbbkwk./.kwwwwwkbbbbkwk./.kwwwwwkssssswk./.kkkkkkkbbbbkkk./.......kkkkkk.../................/................/................" },
  { k: "のーと", c: "thing", s: "なにを かこうかな。", p: "...kkkkkkkkkk.../...kkggggggggk../...kkggggggggk../...kwgkkkkkkkk../...kkgkwwwwwkk../...kkgklllllkk../...kwgklllllkk../...kkgkkkkkkkk../...kkggggggggk../...kwggggggggk../...kkggggggggk../...kkggggggggk../...kwggggggggk../...kkggggggggk../...kkggggggggk../...kkkkkkkkkk..." },
  { k: "ほん", c: "thing", p: "................/..kkkkkkkkkkk.../..krrrrrrrrkkkk./..krrrrrrrrkllk./..krkkkkkkrkllk./..krkyyyykrkllk./..krkkkkkkrkllk./..krrrrrrrrkllk./..krrrrrrrrkllk./..krrrrrrrrkllk./..krrrrrrrrkllk./..krrrrrrrrkllk./..krrrrrrrrkllk./..krrrrrrrrkllk./..kkkkkkkkkkkkk./..k............." },
  { k: "かばん", c: "thing", p: "................/................/......kkkk....../.....kk..kk...../....kk....kk..../.kkkkkkkkkkkkkk./.kTTTTTTTTTTTTk./.kTTTTkkkkTTTTk./.tttttkyykttttt./.kTTTTkkkkTTTTk./.kTTTTTTTTTTTTk./.kTTTTTTTTTTTTk./.kTTTTTTTTTTTTk./.kTTTTTTTTTTTTk./..kkkkkkkkkkkk../................" },
  { k: "かさ", c: "thing", s: "あめでも へっちゃら。", p: "........k......./................/....kkkBkkkk..../...kbsbBbbbbk.../..kbsbbBbbbbbk../.kbBbbbBbbbBbbk./.kbbBbbBbbbBbbk./kbbbBbbBbbbbBbbk/kkkkkkkkkkkkkkkk/........d......./........d......./........d......./........d......./......d.d......./......d.d......./.......d........" },
  { k: "くつ", c: "thing", s: "あるこう！", p: "................/................/................/...kkkkk......../..krrwrwk......./.krrrrwrwk....../.krrrrrrrk....../.krrrrrrrrkkkkk./.krrrrrrrrrrrrk./.krwwrrrrwwwwww./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./.kkkkkkkkkkkkkk./.kwwwwwwwwwwwwk./.kkkkkkkkkkkkkk./................" },
  { k: "ぼうし", c: "thing", s: "ぼうしを かぶって おでかけ。", p: "................/................/........w......./......kkkkk...../.....kwrrrrk..../....kwrrrrrrk.../...krwrrrrrrrk../...krrrrrrrrrk../...krrrrrrrrrk../...kkkkkkkkkkkk./.kkkkkkkkkkkk.../.kkkkkkkkkkkk.../................/................/................/................" },
  { k: "めがね", c: "thing", s: "よく みえる〜！", p: "................/................/................/................/................/................/k.kkkkk..kkkkk.k/.ksswsskksswssk./.kswssskkswsssk./.kssssskksssssk./.kssssskksssssk./..kkkkk..kkkkk../................/................/................/................" },
  { k: "とけい", c: "thing", s: "ちく たく ちく たく。", p: "................/...kk......kk.../..kyyk.kk.kyyk../..kykkkrrkkkyk../...krrkkkkrrk.../..krrkwwkwkrrk../..krkwwwkwwkrk../..krkwwwkwwkrk../..kkwwwwkwwwkk../..kkwwwwkkkwkk../..krkwwwwwwkrk../..krrkwwwwkrrk../...krrkkkkrrk.../...kkkrrkrkk.k../....k.kkkk..k.../................" },
  { k: "てがみ", c: "thing", s: "おてがみ、とどいたよ。", p: "................/................/................/.kkkkkkkkkkkkkk./.kwwwwwwwwwwwwk./.kkkwwwwwwwwwkk./.kwwkwwwwwwwkwk./.kwwwkwwwwkkwwk./.kwwwwkkkkwwwwk./.kwwwwkrrkwwwwk./.kwwwwwkkwwwwwk./.kwwwwwwwwwwwwk./.kwwwwwwwwwwwwk./.kkkkkkkkkkkkkk./................/................" },
  { k: "はさみ", c: "thing", s: "ちょき ちょき。かみを きろう。", p: "................/..kkk......kk.../...kk......kk.../....kk....kk..../....klk..klk..../.....klkklk...../......kkkk....../......klkk....../......kkkk....../...kkk.kk.kkk.../..kkkkk..kkkkk../.kk...kkkk...kk./.kk...kkkk...kk./..kkkkk..kkkkk../..kkkk....kkkk../................" },
  { k: "いす", c: "thing", s: "どうぞ、すわって。", p: "................/...kkkkkkkkk..../...kTTTTTTTk..../...kTTTTTTTk..../...kTTTTTTTk..../...kTTTTTTTk..../...kkkkkkkkkk.../...kk......kk.../.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./..kk........kk../..kk........kk../..kk........kk../..kk........kk../..kk........kk../..kk........kk.." },
  { k: "てれび", c: "thing", s: "なに みる？", p: ".....k.....k..../......k...k...../......k...k...../.kkkkkkkkkkkkkk./.kddddddddddddk./.kkkkkkkkkkkddk./.kkswwssssskdyk./.kkswsssssskddk./.kksssssssskdyk./.kksssssssskddk./.kksssssssskdrk./.kkkkkkkkkkkddk./.kddddddddddddk./.kkkkkkkkkkkkkk./...kk......kk.../................" },
  { k: "でんわ", c: "thing", s: "もしもし？", p: "................/................/..kkkkkkkkkkkk../.krrrrkkkkrrrrk./.krrrk....krrrk./.kkrkk....kkrkk./...k........k.../....kkkkkkkk..../...krrrrrrrrk.../...krrkkkkrrk.../...krkwwwwkrk.../..krrkkwwwkrrk../..krrkwwwwkrrk../..krrrkkwkrrrk../.kkkkkkkkkkkkkk./................" },
  { k: "こっぷ", c: "thing", s: "おみず、どうぞ。", p: "................/..kkkkkkkkkkkk../..kwwwwwwwwwwk../..kwwwwwwwwwwk../..kwwwwwwwwwwk../..kwwwwwwwwwwk../...swssssssss.../...swssssssss.../...swssssssss.../...swssssssss.../...kwsssssssk.../...kwsssssssk.../...kwsssssssk.../...kssssssssk.../...kkkkkkkkkk.../................" },
  { k: "すぷーん", c: "thing", p: "................/..........kk..../........kkllkk../.......klwwlllk./.......klwllllk./.......kllllllk./........kllllk../........mmkkk.../.......mm......./.......mm......./......mm......../.....mm........./....mm........../....mm........../...mm.........../..mm............" },
  { k: "なべ", c: "thing", s: "ぐつ ぐつ、なに にる？", p: "................/.....l....l...../......l....l..../.....l....l...../.......kk......./.......kk......./...kkkkkkkkkk.../...kkkkkkkkkk.../..kmmmmmmmmmmk../kkkmwmmmmmmmmkkk/kkkmwmmmmmmmmkkk/..kmwmmmmmmmmk../..kmmmmmmmmmmk../..kmmmmmmmmmmk../...kkkkkkkkkk.../................" },
  { k: "やかん", c: "thing", p: "................/................/......kkkk....../.....kk..kk...../....kk....kk..../....k......k..../..k.k.kkkk.k..../..k.kkkllkkk..../..kkllllllllk.../..kkllwllllllk../..kllwlllllllk../..kllwlllllllk../..kllllllllllk../...kllllllllk.../....kkkllkkk..../.......kk......." },
  { k: "らっぱ", c: "thing", s: "ぷっぷ ぷー！", f: 1, p: "................/................/..............kk/....kkk......kyk/....kkk....kkywk/....kyk...kyyywk/....kkk..kyyywyk/kOkkkkkkkkyyyyyk/kOkkkkkkkkyyyyyk/.........kyyyyyk/..........kyyyyk/...........kkyyk/.............kyk/..............kk/................/................" },
  { k: "ぴあの", c: "thing", s: "ぽろん ぽろん♪", p: "................/.kkkkkkkkkkkkkk./.kdTTTTTTTTTTdk./.kdTtTtTTTTTTdk./.kdTTTTTTTTTTdk./.kddddddddddddk./.kddddddddddddk./.kddddddddddddk./.kkkkkkkkkkkkkk./.kkkwkwwwkwkwkk./.kkkwkwwwkwkwkk./.kkwwwwwwwwwwkk./.kkkkkkkkkkkkkk./.kddddddddddddk./.kkkkkkkkkkkkkk./..kk........kk.." },
  { k: "ぎたー", c: "thing", s: "じゃかじゃーん！", p: ".............kkk/.............kTk/.............kkk/............kk../...........kk.../.......kkkkTk.../......kttkTk..../...kkkttttkk..../..kttttttttk..../.ktttkkkttk...../.ktttkkktk....../.ktttttttk....../.kttTttttk....../..kTttttk......./...kkkkk......../................" },
  { k: "ふうせん", c: "thing", p: ".......kk......./.....kkrrkk...../....krwrrrrk..../...krwrrrrrrk.../...krwrrrrrrk.../..krrrrrrrrrrk../..krrrrrrrrrrk../..krrrrrrrrrrk../...krrrrrrrrk.../...krrrrrrrrk.../....krrrrrrk..../.....krrrrk...../......kkkk....../.......rr......./........k......./.......k.k......" },
  { k: "ぼーる", c: "thing", s: "ぽーんと なげて！", p: "................/....rkkyykkb..../...rrwwyywwbb.../..rrwwwyywwbbb../.rrwrwwyywwbbbb./.rrrrwwyywwbbbb./.rrrrwwkkwwbbbb./.rrrrwkwwkwbbbb./.rrrrwkwwkwbbbb./.rrrrwwkkwwbbbb./.rrrrwwyywwbbbb./.rrrrwwyywwbbbb./..rrrwwyywwbbb../...rrwwyywwbb.../....rkkyykkb..../................" },
  { k: "ろぼっと", c: "thing", s: "ぴこ ぴこ。ぼくも ろぼっと？", f: 1, p: "........r......./........k......./...kkkkkkkkkk.../...kllllllllk.../...klsllllslk.../...klsllllslk.../...kllllllllk.../...kkkkkkkkkk.../................/.kk.kkkkkkkk.kk./.kk.klrlrlrk.kk./.kk.kllllllk.kk./....kllylylk..../....kkkkkkkk..../.....kk..kk...../.....kk..kk....." },
  { k: "らじお", c: "thing", s: "きこえる？ ざざー…♪", p: "....k.........../.....kk........./.......k......../........kk....../.kkkkkkkkkkkkkk./.kooooooooooook./.kookkooooooook./.kkkddkkookkkkk./.kkdldlkookkkkk./.kkddldkooooook./.kkdldlkooooook./.kokddkooookkok./.kookkoooookkok./.kooooooooooook./..kkkkkkkkkkkk../................" },
  { k: "ろうそく", c: "thing", s: "ふーって したら きえちゃう。", p: ".......kk......./......kook....../......kyyk....../......kyyk....../......kyyk....../.......kk......./....kkkkkkkk..../....kwlwwwwl..../....kwlwwwwl..../....kwlwwwwk..../....kwwwwwwk..../....kwwwwwwk..../....kwwwwwwk..../....kwwwwwwk..../....kwwwwwwk..../....klkkkkkl...." },
  { k: "まふらー", c: "thing", s: "ぽかぽか あったか。", p: "................/................/.kkkkkkkkkkkkkk./.krhrrrrrrrrrrk./.kwwwwwwwwwwwww./.krrrrrrrrrrrrk./.kkrrrrkkrrrrhk./...krrk..krrk.../...krrk..krrk.../...kwww..kwwk.../...kkkk..krrk.../.........krrk.../....rkr..kwwk.../.........kkkk.../................/.........rkrk..." },
  { k: "ぱんつ", c: "thing", s: "ぱんつ！ ちゃんと はいてる？", f: 1, p: "................/................/................/.kkkkkkkkkkkkkk./.kssssssssssssk./.kssssssssssssk./.ksshsssshssssk./.ksssssssssshsk./.kkkksssssskkkk./..k.ksshsssk.k../...kksssssskk.../...kksssshskk.../....kssssssk..../.....kkkkkk...../................/................" },
  { k: "いえ", c: "thing", s: "ただいま〜！", p: "................/.......kk..kk.../......krrk.kk.../.....krrrrkkk.../....krrrrrrkk.../...krrrrrrrrk.../..krrrrrrrrrrk../.kkkkkkkkkkkkkk./..kwwwwwwwwwwk../..kkkwwwwwwkkk../..kkkwwkkwwkkk../..kkkwwkkwwkkk../..kwwwwkkwwwwk../..kwwwwkywwwwk../..kwwwwkkwwwwk../..kkkkkkkkkkkk.." },
  { k: "るーぺ", c: "thing", s: "ちいさい ものも、おおきく みえる！", p: ".....kk........./...kkyykk......./..kykkkkyk....../.kykwssskyk...../.kkwssssskk...../kykwssssskyk..../kyksssssskyk..../.kksssssskk...../.kyksssskyk...../..kykkkkykk...../...kkyykkkTk..../.....kk...kTk.../...........kTk../............kTk./.............kk./................" },
  { k: "るびー", c: "thing", s: "きらっ！ たからもの。", p: "................/................/....kkkkkkkkk.../...krkrrrrrkk.../..krrwrrrrrkrw../.krrwrkrrrkrrrk./.kkkkkhkkkkkkkkk/..krrrhrrrrrrk../...krrrhrrrrk.../...krrrhrrrrk.../....krrhrrrk..../.....krhrrk...../......krhk....../.......kh......./........h......./................" },
  { k: "ぬいぐるみ", c: "thing", s: "ぎゅーって して ねよう。", p: "................/..kkk.kkkk.kkk../.kttkkttttkkttk./..ktkttttttktk../..kkttkttkttkk../...kttttttttk.../...kttkkkkttk.../...kttkkkkttk.../....kkttttkk..../..kkktrrrktkkk../.kttkttttttkttk./.kttktyyyytkttk./..kkttyyyyttkk../...kttyyyyttk.../....kktyytkk..../......kkkk......" },
  { k: "よーよー", c: "thing", s: "しゅるしゅる〜。", p: "........k......./........k......./........k......./........k......./.......kk......./.....kkrrkk...../....krrrrrrk..../...krhrrrrrrk.../...khrrkkrrrk.../..krrrkwwkrrrk../..kkkkkkkkkkkk../...krrrkkrrrk.../...krrrrrrrrk.../....krrrrrrk..../.....kkrrkk...../.......kk......." },
  { k: "むぎわらぼうし", c: "thing", s: "なつやすみの においが する。", p: "................/................/................/................/......kkkk....../.....wyyyyk...../....wyyyyyyk..../....kyyyyyyk..../...rrrrrrrrrr.../..krrrrrrrrrrk../kkykkkkkkkkkkykk/kyyyyyyyyyyyyyyk/.kOyyyyyyyyyyOk./..kkkyOyyyOkkk../.....kkkkkk...../................" },
  { k: "えほん", c: "thing", p: "................/................/.kkkkkkkkkkkkkk./.kkkkkkkkkkkkkk./.kkwwwwwwwwwwkk./.kkwwwwwwkkkwkk./.kkwwwwwwkykwkk./.kkwwwkwwkkkwkk./.kkwwkkwwwwwwkk./.kkwwkgkwwwwwkk./.kkwkgggkkkwwkk./.kkkggggkGGkwkk./.kkkkkkkkkkkkkk./.kbbbbbbbbbbbbk./.kkkkkkkkkkkkkk./................" },
  { k: "さいころ", c: "thing", s: "なにが でるかな？", p: "................/......kkkk....../....kkwwwwkk..../..kkwwrrrrwwkk../.kkkwwwrrwwwkkk./.kkkkkwwwwkkkkk./.kwwkkkkkkkkllk./.kwkwwkkkkllllk./.kwwwwwkklkllkk./.kwwkwwkklllllk./.kwwwwwkkllkllk./.kwwwwwkklllklk./..kkwwkkklllkk../....kkwkklkk.k../......kkkk....../................" },
  { k: "りゅっく", c: "thing", s: "おべんとう いれて、しゅっぱつ！", p: ".......kk......./.....kkkkkk...../.....k....k...../...kkkkkkkkkk.../..kggggggggggk../..kggggggggggk../..kggGGGGGGggk../..kggggggggggk../..kggggggggggk../..kggkkkkkkggk../..kgkGGGGGGkgk../..kgkGGGyGGkgk../..kgkGGGGGGkgk../..kgkGGGGGGkgk../...kgkkkkkkgk.../....kkkkkkkk...." },
  { k: "うきわ", c: "thing", s: "ぷかぷか〜。", p: "................/.....rrrkkk...../...rrrrrwwwkk.../..rrrwrrwwwwwk../..rrwrrrkwwwwk../.rrrrrr..kkwwwk./.rrrr......kwwk./.rrrr......kwwk./.kwwk......rrrr./.kwwk......rrrr./.kwwwkk..rrrrrr./..kwwwwkrrrrrr../..kwwwwwrrrrrr../...kkwwwrrrrr.../.....kkkrrr...../................" },
  { k: "つくえ", c: "thing", s: "べんきょう、がんばろう。", p: "................/................/................/.kkkyykkkkkkkkk./.kttttttttttttk./.kkkkkkkkkkkkkk./..kkkkkkkkkkkk../..kmmmmmmmmmmm../..kkkkkkkkkkkk../..k..........k../..k..........k../..k..........k../..k..........k../..k..........k../..k..........k../..k..........k.." },
  { k: "つみき", c: "thing", s: "たかく つもう！", p: "................/.......kk......./......kyyk....../.....kkkkkk...../.....wkkkkk...../.....kggggk...../.....kggggk...../.....kggggk...../.....kkkkkk...../.kkkkkkkkkkkkkk./.kwrrrrkkwbbbbk./.krrrrrkkbbbbbk./.krrrrrkkbbbbbk./.krrrrrkkbbbbbk./.krrrrrkkbbbbbk./.kkkkkkkkkkkkkk." },
  { k: "まいく", c: "thing", s: "あー あー、きこえますか？", p: "................/.....kwkkkk...../....klmlmlmk..../....kllllllk..../....kmlmlmlm..../....kllllllk..../.....kmlmlm...../.....kkkkkk...../.....kkkkkk...../......kkkk....../......kddk....../......kddk....../......kddk....../......kddk....../.......kk......./.......kk......." },
  { k: "こま", c: "thing", s: "くるくる まわれ〜！", p: ".......kk......./.......kk......./.......kk......./.......kk......./...kkkkkkkkkk.../.kkyyyyyyyyyykk./.koyyyyyyyyyyok./.kkkyyyyyyyykkk./..krkkkkkkkkrk../...krrrrrrrrk.../....bbbbbbbb..../....krrrrrrk..../.....krrrrk...../......krrk....../.......kk......./................" },
  { k: "すべりだい", c: "thing", s: "しゅーっと すべろう！", p: "................/.kkkkkk........./.k...kkk......../.k...k.kk......./.k...k.kyk....../.kmmmk..kk....../.k...k...kk...../.k...k...kyk..../.kmmmk....kk..../.k...k....kyk.../.k...k.....kyk../.kmmmk.....kyk../.k...k......kyk./.k...k......kyyk/.k...k.......kyk/.k...k........kk" },
  { k: "おりがみ", c: "thing", s: "かみで つくった つるだよ。", p: "................/................/..............k./........r....k../.k.....kr...kk../.kk...khrk.kk.../..k..khhrhkk..../..kkkhhhrhhk..../...khhhhrhhhk.../...kkhhhrhhk..../.....khhrhk...../......khrk....../.......kr......./........r......./................/................" },
  { k: "おなら", c: "thing", s: "ぷぅ〜。しつれい しました。", f: 1, p: "................/................/................/................/........kkkk..../.......kyyyyk.../kkkk..kyywwyyk../....kkyyyyyyyk../...kyyyyyyyyyk../.kkkyyywyyyyyk../...kyyyyyyyyyyk./....kyyykyyyyyk./kkkk.kkk.kyyyyk./.........kkkkk../................/................" },
  { k: "なぞなぞ", c: "thing", s: "なぞなぞ だーれだ？", f: 1, p: ".......kk......./....kkkwwkkk..../..kkwwkkkkwwkk../..kwwkyyyykwwk../.kwwkyykkyykwwk./.kwwkkkwkyykwwk./.kwwwwwkyykwwwk./.kwwwwwkykwwwwk./.kwwwwwkkkwwwwk./.kwwwwwkykwwwwk./..kwwwwkkkwwwk../...kwkwwwwkkk.../...kk.kkkk....../..kk............/..k............./................" },
  { k: "ますく", c: "thing", s: "かぜ、ひいてないよ。", p: "................/................/................/................/..kkkkkkkkkkkk../.kkwwwwwwwwwwkk./kkkwllllllllwkkk/k.kwwwwwwwwwwk.k/kkkllllllllllkkk/kkkwwwwwwwwwwkkk/.kkwllllllllwkk./...kkkkkkkkkk.../................/................/................/................" },
  { k: "べっど", c: "thing", s: "おやすみ なさい。", p: "................/................/................/................/.k............../.k............../.k.kkk........../.k.kwwk........./.k.kwwkkkkkkkkk./.kkkkkkbbbbbbkk./.kkwwwssssssssk./.kkwwwkbbbbbbkk./.kkkkkkkkkkkkkk./.kttttttttttttk./.k............k./.k............k." },
  { k: "やま", c: "nature", s: "やっほー！", p: "................/..........k...../.........kk...../.........ww...../........wwww..../........wwww..../.......wwwwww.../....kk.kgwwgk.../....kkkggggggk../...kGGkggggggk../..kGGkggggggggk./..kGGkggggggggk./.kGGkggggggggggk/kGGGkggggggggggk/kGGkgggggggggggk/kkkkkkkkkkkkkkkk" },
  { k: "うみ", c: "nature", s: "ざぶーん！", p: "...........kk.../..........kyyk../..........kyyk../..........kkkk../................/ssssssssssssssss/bbbbbbbbbbbbbbbb/bbwwbbbbbbwwbbbb/bwssswbbbwssswbb/wbbbbswbwbbbbswb/bbbbbbbbbbbbbbbb/bbbbbbwwbbbbbbww/bbbbbwssswbbbwss/bbbbwbbbbswbwbbb/bbbbbbbbbbbbbbbb/bbbbbbbbbbbbbbbb" },
  { k: "くも", c: "nature", s: "ふわふわ、どこへ いくの？", p: "................/................/................/................/......kkkk....../.....kwlwwk...../....kwlwwwwk..../..kkwwwwwwwwkk../.kwwwwwwwwwwwwk./.kwwwwwwwwwwwwk./.kwwwwwwwwwwwwk./.kwllwwwwwwwlwk./..kkklkkkkllkk../................/................/................" },
  { k: "かみなり", c: "nature", s: "ごろごろ ぴかっ！", p: "................/........kkkkk.../..kkkkkkmmmmmk../..kmmmmmmmmmmk../.kmmmmmmmmmmmk../.kmmmmmmmmmmmmk./.kmmmmmmmmmmmmk./.kkkkkkkkkkkkkk./......kyyk....../......kyk......./.....kkyykk...../.......kyk....../......kyk......./......kk......../................/................" },
  { k: "にじ", c: "nature", s: "8 いろ…じゃなくて 7 いろ！", p: "................/................/................/.....kkkkkk...../....krrrrrrk..../...krroooorrk.../..krooyyyyoork../.krooyggggyoork./.kroyggssggyork./.royygsbbsgyyor./kroygsbbbbsgyork/kkkkgsbppbsgkkkk/kwwwk......kwwwk/kkkk........kkkk/................/................" },
  { k: "たいよう", c: "nature", s: "ぽかぽか いい てんき！", p: ".......oo......./........o......./..o..........o../...o.kkkkkk.o.../....kyyyyyyk..../...kyyyyyyyyk.../...kyyyyyyyyk.../oo.kyykyyykyk..o/o..kyyyyyyyyk.oo/...khyyyyyyhk.../...kyykyykyyk.../....kyykkyyk..../...o.kkkkkk.o.../..o..........o../........o......./.......oo......." },
  { k: "みかづき", c: "nature", s: "おつきさま、こんばんは。", p: "................/.....kkk......../...kkyk........./...kyk........../..kyyk........../.kyyk.........../.kywk.........../.kywyk........../.kyyyk........../.kyyyk........../.kyyyyk........./..kyyyyk......../...kyyyykkkkky../...kkyyyyyykk.y./.....kkkkkk.y.../................" },
  { k: "ほし", c: "nature", s: "きらきら ひかる。", p: "................/................/.......kk......./.......kk......./......kyyk....../....kkywyykk..../.kkkyywyyyyykkk./..kkyyyyyyyykk../....kyyyyyyk..../.....kyyyyk...../....kyyyyyyk..../....kyyyyyyk..../....kykkkkyk..../....kk....kk..../...kk......kk.../................" },
  { k: "はな", c: "nature", s: "いい におい。", p: "......kkkk....../.....khhhhk...../...kkkkhhkkkk.../...khhkhhkhhk.../..khhhkwkkhhhk../...khhkyykkhk.../...kkkkkkkhkk.../....khhhkhhk..../....khhhkhhk..../....khhkkhhk..../.....kk.Gkkkkk../..kkkkk.Gkkkkk../..kkkkk.G......./........G......./........G......./........G......." },
  { k: "き", c: "nature", s: "おおきく なあれ。", p: "................/......kkkk....../.....kggggk...../....kgGggggk..../...kgGggggggk.../..kggggggggwgk../.kggggggggggggk./.kggggwgggggggk./kgggGggggggggggk/.kgggggkkgGgggk./.kkggkkTTkkggkk./...kk.kTTk.kk.../......kTTk....../......kTTk....../......kTTk....../......kkkk......" },
  { k: "はっぱ", c: "nature", s: "みどりの はっぱ。", p: "................/............kkk./........kkkkggk./.......kgggggk../......kgggggGk../.....kgggggGgk../....kggggGGggk../...kgggggGGggk../...kggGgGgggk.../...kgggGGggk..../..kggGGgggk...../..kggGgGgk....../..kgGgkkk......./..GGkk........../.GG............./G..............." },
  { k: "さくら", c: "nature", s: "はるが きたね。", p: "................/......kkkk....../.....khhhhk...../.....khhhhk...../..kkkkhhhhkkkk../.khhhhkhhkhhhhk./.kkhhhwwwwhhhhk./.khhhhwhwhhhhhk./..khhhwhyhkkhk../...kkkwwhwhhk.../...khhhhkhhhk.../..khhhhhkhhhhk../...khhhhkhhhk.../...kkkkkkkkkk.../....k.......k.../................" },
  { k: "ひまわり", c: "nature", s: "おひさまの ほうを むいてるよ。", p: "......kkkk....../....kkkyykkk..../...kyykyykyyk.../...kyykkkkyyk.../...kykkkkkkyk.../.kkykkTTTTkkykk./.kyyykTOTOkyyyk./.kyykkTTOTkkyyk./..kkkkkOTOkkkk../...kyykkkkyyk.../...kyykkkkyyk.../...kkkkkkkkkk.../...kk.kkkk....../....kkkkk......./....kk.kk......./.......kk......." },
  { k: "ちゅーりっぷ", c: "nature", s: "さいた さいた♪", p: "................/................/...k...kk...k.../...kk.krrk.kk.../...krkrrrrkrk.../...krhrrrrrrk.../...krhrrrrrrk.../....krhrrrrk..../....krrrrrrk..../....kkkkkkkk..../...kgk..G.kgk.../...kgk..G.kgk.../...kgk..G.kgk.../...kgk..G.kgk.../...kgk..G.kgk.../....k...G..k...." },
  { k: "あさがお", c: "nature", s: "なつやすみの あさ。", p: "................/....kkkkkkk...../...kbbbsbbbk..../..kbbbbbbbbbk.../.kbbbbbwbbbbk.../.kbbbwwwwbbbbk../.kbsbwwywwbsbk../.kbbbwwywwbbbk../.kbbbbwwwbbbk.../..kbbbbbbbbbkkkk/...ksbbbbbskkgk./....kkbbbkkkggk./......kkk...kGk./...........GGkk./..........G...../.........G......" },
  { k: "どんぐり", c: "nature", s: "ころころ どんぐり。", p: "................/.......kk......./.......kk......./.......kk......./....kktTtktk..../...kTtTtTtTtk.../...kTTtTtTtTk.../...kkkkkkkkkk.../....kOOOOOOk..../....kOoOOOOk..../....kOoOOOOk..../....kOoOOOOk..../.....kOoOOk...../......kOOk....../.......kk......./................" },
  { k: "ゆきだるま", c: "nature", s: "さむくても げんき！", p: ".....kkkkkk...../.....krrrrk...../.....kkkkkk...../.....kwwwwk...../....kwwwwwwk..../....kwkwwwkk..../....kwwwoowk..../.....kwwwwk...../T...rrrrrrrr..../.T.kwwwwwwwwk..T/..TwwwwwwwwwwkT./..kwwwwwkwwwwk../...kwwwwwwwwk.../...kwwwwkwwwk.../....kkkwwkkk..../.......kk......." },
  { k: "もみじ", c: "nature", s: "あかい はっぱ、きれい。", p: "................/................/.......kk......./....kk.ko.kk..../....krkrokrk..../k...krrrorrk...k/.kkkrrrrorrrkkk./..krorrrorrrok../...krorrorrok.../..krkkoooookk.../.kkk..krok..kk../.......ko......./.......ko......./.......kk......./.......kk......./.......kk......." },
  { k: "みず", c: "nature", s: "ごくっ。おいしい みず。", p: "................/.......kk......./.......kk......./......kssk....../......kssk....../.....kssssk...../.....kssssk...../....kssssssk..../...kssssssssk.../...kswssssssk.../...kswssssssk.../...ksswsssssk.../...kssssssssk.../....kssssssk..../.....kkkkkk...../................" },
  { k: "さぼてん", c: "nature", p: "........h......./......kkkk....../......kggk....../......kGgk..kkk./.kkk..kggk..kgk./.kgk..kggG..kgk./.kgk..kggkkkkgk./.kgkkkkGgkkkkkk./.kkkkkkggk....../......kggG....../......kggk....../...kkkkkkkkkk.../...kooooooook.../....kooooook..../....kooooook..../....kkkkkkkk...." },
  { k: "よつば", c: "nature", s: "みつけたら いいこと あるかも。", p: "................/................/...kkkk..kkkk.../..kggggkkggggk../..kgwggkkgwggk../..kggggkkggggk../..kggggkkggggk../...kkkkkkkkkk.../...kkkkkkkkkk.../..kggggkGggggk../..kgwggkkGwggk../..kggggkkGgggk../...kggk..kGgk.../....kk....Gk..../...........G..../...........G...." },
  { k: "でんしゃ", c: "ride", s: "がたん ごとん。", p: "....k.....k...../.....kk.kk....../.kkkkkkkkkkkkkk./kggggggggggggggk/kgwsggwsgswggswk/kgssggssgssggssk/kgssggssgssggssk/kggggggggggggggk/kggggggggggggggk/kGGGGGGGGGGGGGGk/kGGGGGGGGGGGGGGk/kggggggggggggggk/.kkkkkkkkkkkkkk./mmmddmmmmmmddmmm/...dd......dd.../................" },
  { k: "くるま", c: "ride", s: "ぶっぶー！", p: "................/................/................/.....kkkkkk...../.....kkkkkkk..../....kkskkskk..../...krkkkkkkrk.../.kkrrrrrrrrrrkk./.krrrrrrrrrrrrk./.yrrrrrrrrrrrrky/.krkkrrrrrrkkrk./.kkddkrrrrkddkk./.kkdlkkkkkkdlkk./..kddk....kddk../...kk......kk.../................" },
  { k: "ばす", c: "ride", s: "つぎ とまります。", p: "................/................/.kkkkkkkkkkkkkk./.kyyyyyyyyyyyyk./.kkkykkykkkykkk./.kkkykkykskykkk./.kkkykkykkkykkk./.kyyyyyyyyyyyyk./.kyyyyyyyyyyyyk./.kyyyyyyyyyyyyk./.OOOOOOOOOOOOOO./.kykkyyyyyykkyk./.kkddkkkkkkddkk./..kdlk....kdlk../..kkkk....kkkk../................" },
  { k: "ふね", c: "ride", s: "ぼー！ しゅっこう！", p: "................/.........dd...../.........kk...../.........kk...../.........kk...../....kkkkkkkkk.../....kwwwwwwwk.../....kswswswsk.../....kkkkkkkkk.../.kkkkkkkkkkkkkk./.wwwwwwwwwwwwwww/..kbbbbbbbbbbk../..kbbbbbbbbbbk../...kkkkkkkkkk.../ssssssssssssssss/ssssssssssssssss" },
  { k: "ひこうき", c: "ride", s: "びゅーん！ そらの たび。", p: "................/.kkk............/.kbk............/.kbbk.........../.kbbk.........../.kbbk.........../.kkkkkkkkkkkkkk./.kwwwwswswswBBk./.kwwwwwwwwwwwwwk/.bbbbbkkkkkkkkk./......klk......./.....kllk......./.....klk......../.....klk......../.....kk........./................" },
  { k: "じてんしゃ", c: "ride", s: "ちりん ちりん！", p: "................/................/....dddd..dddd../......r....r..../......r....r..../.......r....r.../.......rrrrrr.../......r....rr.../..kkkr....rkrk../.k...r....r.r.k./kk..r.k..r..r.kk/k..rrrrrrk..r..k/kk....k..k....kk/.kk.kk....kk.kk./..kkk......kkk../................" },
  { k: "しんかんせん", c: "ride", p: "................/................/................/................/................/kkkkkkkkkk....../kwwwwwwwwwk...../kwswswswwsskkk../kwwwwwwwwwwwwwk./kwwwwwwwwwwwwwwk/bbbbbbbbbbbbbwwk/kwwwwwwwwwwwwwk./kkkkkkkkkkkkkk../................/mmmmmmmmmmmmmmmm/................" },
  { k: "ろけっと", c: "ride", s: "うちゅうへ、しゅっぱつ！", p: "................/.......kk......./......krrk....../......krrk....../.....kkkkkk...../.....kwwwwk...../.....kwkkwk...../.....kksskk...../....kwwkkwwk..../....kwlwwwwk..../.....klwwwk...../...k.kwwwwk.k.../...kkkwwwwkkk.../..kkkkwwwwkkkk../......kyyk....../.......kk......." },
  { k: "へりこぷたー", c: "ride", s: "ばたばた ばた！", p: "................/.kkkkkkkkkkkkkk./................/................/.....kkkk......./...kkyyyyk.....k/..ksssyyyyk....k/..ksssyyyyykkkkk/..ksssyyyyykkkkk/..ksssyyyyk....k/...kkyyyyk....../.....kkkk......./....k....k....../..kkkkkkkkkk..../................/................" },
  { k: "とらっく", c: "ride", s: "にもつ、はこぶよ。", p: "................/................/.kkkkkkkkk....../.koooooook....../.kyooooyok....../.koooooookkkkkk./.koooooookkkkkk./.koooooookkkskk./.koooooookkkkkk./.koooooookkbbbk./.kokoooookkbkbk./.kkdkkkkkkkkdkk./.kdldk....kdldk./..kddk....kddk../..kkk......kkk../................" },
  { k: "たくしー", c: "ride", s: "どちらまで？", p: "................/......kkkk....../......kkkk....../.....kkkkkk...../....kkkkkkkk..../....kkskkskk..../...kykkkkkkyk.../.kkyyyyyyyyyykk./.kyyyyyyyyyyyyk./.kyyyyyyyyyyyyk./.kkkkkkkkkkkkkkk/.kkddkyyyykddkk./.kkdlkkkkkkdlkk./..kddk....kddk../...kk......kk.../................" },
  { k: "しょうぼうしゃ", c: "ride", s: "うー うー！ かじは どこ？", p: "................/..........kk..../..kkkkkkk.kk..../...k.k.k......../.kkkkkkkkkkkkkk./.krrrrrrrrrkkkk./.krrrrrrrrrkskk./.krrrrrrrrrkkkk./.krrrrrrrrrrrrk./.krrrrrrrrrrrrk./.wwkwwwwwwwwkwww/.kkdkkkkkkkkdkk./.kdldk....kdldk./..kddk....kddk../..kkk......kkk../................" },
  { k: "ぱとかー", c: "ride", s: "ぴーぽー ぴーぽー！", p: "................/.......kk......./.......kk......./.....kkkkkk...../....kkkkkkkk..../....kkskkskk..../...kwkkkkkkwk.../.kkwwwwwwwwwwkk./.kwwwwwwwwwwwwk./.kwwwwwwwwwwwwk./.kkkkkkkkkkkkkk./.kkddkddddkddkk./.kkdlkkkkkkdlkk./..kddk....kddk../...kk......kk.../................" },
  { k: "よっと", c: "ride", s: "かぜに のって すいすい。", p: "........T......./......k.T......./......k.T......./.....kk.Tk....../....kwk.Tk....../....kwk.Tkk...../...kwwk.Tkrk..../...kwwk.Tkrrk.../..kwwwk.Tkrrk.../.kkkkkk.Tkkkkk../kkkkkkkkkkkkkkkk/.kbbbbbbbbbbbbk./..kbbbbbbbbbbk../...kkkkkkkkkk.../................/ssssssssssssssss" },
  { k: "ききゅう", c: "ride", s: "ふわーっと そらへ。", p: ".....kkkkkk...../...kkyyggbbkk.../..kryyyggbbbrk../..kryyyggbbbrk../.krryyyggbbbrrk./.krryyyggbbbrrk./.krryyyggbbbrrk./.krryyyggbbbrrk./..kryyyggbbbrk../..kryyyggbbbrk../...kkyyggbbkk.../....kkkkkkk.k.../.....k.....k..../......kkkkk...../......kTTk....../......kkkk......" },
  { k: "きしゃ", c: "ride", s: "しゅっしゅっ ぽっぽー！", p: ".....kk........./.kkkkllk......../.klllkkk.kkkkkk./.kkkk....kddddk./..kdk....kdkkkk./..kdk....kdkykk./.kkkkkkkkkdkkkk./.kdddddddkddddk./.kdddddddkddddk./.kdddddddkddddk./.kdddddddkddddk./.rrrrrrrrrrrrrr./..kkk.kkk..kkk../.kdlk.kldk.kldk./.kkdk.kdkk.kdk../...k...k....k..." },
  { k: "しんごう", c: "ride", s: "あおは すすめ！", p: "................/mmmmmmmmmmmmmmmm/mmmmmmmmmmmmmmmm/.kkkkkkkkkkkkkk./kdgggdyyyydrrrdk/kgwgggywyyrwrrrk/kgggggyyyyrrrrrk/kdgggdyyyydrrrdk/.kddddddddddddk./..kkkkkkkkkkkk../.......kk......./.......kk......./.......kk......./.......kk......./.......kk......./.......kk......." },
];
// </words>

/* ───── しりとりの 決まり ───── */

const SMALL: Readonly<Record<string, string>> = { ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お", っ: "つ", ゃ: "や", ゅ: "ゆ", ょ: "よ", ゎ: "わ" };
const DAK = "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ";
const SEI = "かきくけこさしすせそたちつてとはひふへほはひふへほう";
/** てんてん・まるを とった字（小さい 字は 大きく） */
export function baseOf(ch: string): string {
  const i = DAK.indexOf(ch);
  return i >= 0 ? SEI[i] : (SMALL[ch] ?? ch);
}
const ROWS = ["あいうえお", "かきくけこ", "さしすせそ", "たちつてと", "なにぬねの", "はひふへほ", "まみむめも", "や.ゆ.よ", "らりるれろ", "わ...を"];
/** 五十音の 行（あ 0・か 1・さ 2・た 3・な 4・は 5・ま 6・や 7・ら 8・わ 9。ほかは -1） */
export const rowOf = (ch: string) => ROWS.findIndex((r) => r.includes(baseOf(ch)));
/** その字の 母音（あ い う え お。わからない 字は そのまま） */
export function vowelOf(ch: string): string {
  const r = ROWS[rowOf(ch)];
  return r ? "あいうえお"[r.indexOf(baseOf(ch))] : ch;
}
/** つなぐ 字：おわりの 字（「ー」は のばした 音の 母音・小さい 字は 大きく） */
export function tailOf(w: string): string {
  const s = [...w];
  const last = s[s.length - 1] ?? "";
  if (last === "ー") return vowelOf(s[s.length - 2] ?? "");
  return SMALL[last] ?? last;
}
export const headOf = (w: string) => [...w][0] ?? "";
export const endsN = (w: string) => tailOf(w) === "ん";
/** prev の つぎに next が つながる（てんてん・まるは つけても とっても いい） */
export const fits = (prev: string, next: string) => baseOf(tailOf(prev)) === baseOf(headOf(next));
/** てんてん・まるの ある字（はじめの 字に 出てくる ものだけ。ぢ・づ・ゔ は 出さない） */
const MARKS = "がぎぐげござじずぜぞだでどばびぶべぼぱぴぷぺぽ";

/**
 * つなぐ 字の 説明。t：つなぐ 字・from：もとの おわり（「しゃ」「たー」など）・
 * how：plain そのまま／small 小さい 字を 大きく／long のばす 音・ok：はじめに きて いい 字（t が さき）
 */
export type Need = { t: string; from: string; how: "plain" | "small" | "long"; ok: readonly string[] };
export function needOf(w: string): Need {
  const s = [...w];
  const last = s[s.length - 1] ?? "";
  const t = tailOf(w);
  const how = last === "ー" ? "long" : SMALL[last] ? "small" : "plain";
  const b = baseOf(t);
  const ok = [t, ...[b, ...MARKS].filter((x, i, a) => a.indexOf(x) === i && x !== t && baseOf(x) === b)];
  return { t, from: how === "plain" ? last : s.slice(-2).join(""), how, ok };
}

/* ───── 札の くばり方・しろの えらび方 ───── */

export type Rand = () => number;
/** つづいた かずが これより 少ないうちは、あなたの つながる 札を、しろが つづけられる ものから 出す */
export const SAFE_UNTIL = 20;
/** つづいた かずが これから あとは、しろが「こまった…」と まける ことが ある */
export const TIRED_FROM = 20;
/** 見まちがえやすい 字（つなぐ 字 → はじめの 字が これなら、まちがいの 札に えらびやすい） */
const LOOK: Readonly<Record<string, string>> = {
  あ: "おめ", い: "こり", う: "らつ", え: "ろそ", お: "あす", か: "やせ", き: "さちま", く: "へし", け: "はほに", こ: "いに", さ: "ちき", し: "つもく", す: "おむ", せ: "やさ", そ: "てろ",
  た: "なに", ち: "さら", つ: "うし", て: "そと", と: "てそ", な: "たふ", に: "たこけ", ぬ: "めね", ね: "れわぬ", の: "めあ", は: "ほけよ", ひ: "いし", ふ: "みな", へ: "くて", ほ: "はま",
  ま: "ほも", み: "よふ", む: "すお", め: "ぬあの", も: "しま", や: "かせ", ゆ: "ねわ", よ: "まほ", ら: "うちる", り: "いけ", る: "ろら", れ: "ねわ", ろ: "るそ", わ: "れね",
};
const HEAD = new Map<string, string>();
const TAIL = new Map<string, string>();
for (const w of WORDS) {
  HEAD.set(w.k, baseOf(headOf(w.k)));
  TAIL.set(w.k, baseOf(tailOf(w.k)));
}
const headB = (w: Word) => HEAD.get(w.k) ?? "";
const tailB = (w: Word) => TAIL.get(w.k) ?? "";
const VALID = WORDS.filter((w) => !endsN(w.k));
const TRAPS = WORDS.filter((w) => endsN(w.k));
const pick = <T>(a: readonly T[], rand: Rand): T => a[Math.min(a.length - 1, Math.floor(rand() * a.length))];
function shuffle<T>(a: T[], rand: Rand): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const plus = (used: ReadonlySet<string>, k: string) => new Set(used).add(k);

/** prev の つぎに 言える ことば（つかっていない・「ん」で おわらない） */
export const nextOf = (prev: string, used: ReadonlySet<string>) => {
  const b = baseOf(tailOf(prev));
  return VALID.filter((w) => headB(w) === b && !used.has(w.k));
};
/** しろが 言える ことば：言ったあと、あなたの つながる ことばが 1 つは のこる もの */
export const shiroCan = (prev: string, used: ReadonlySet<string>) => nextOf(prev, used).filter((w) => nextOf(w.k, plus(used, w.k)).length > 0);

/** あなたの 札 4 まい（つながる 札が 1 まいも ないときは 空） */
export function deal(prev: string, used: ReadonlySet<string>, n: number, rand: Rand): Word[] {
  const all = nextOf(prev, used);
  const safe = n < SAFE_UNTIL ? all.filter((w) => shiroCan(w.k, plus(used, w.k)).length > 0) : all;
  const good = safe.length ? safe : all;
  if (!good.length) return [];
  const hand = shuffle([...good], rand).slice(0, good.length > 1 && rand() < (n < 6 ? 0.5 : 0.35) ? 2 : 1);
  const b = baseOf(tailOf(prev));
  const traps = TRAPS.filter((w) => headB(w) === b);
  if (traps.length && rand() < 0.6) hand.push(pick(traps, rand));
  // まちがいの 札（はじめの 字が ちがう。はじめの 字は ばらばらに）。わけ：1 おわりに その字・2 にている 字・3 まえの ことばの 字・4 どこかに その字。
  // 同じ わけの 札が つづかないように、2 まい目からは 点を へらす
  const s = [...prev];
  const near = new Set([baseOf(s[0] ?? ""), baseOf(s[s.length - 2] ?? "")]);
  const look = LOOK[b] ?? "";
  const whyOf = (w: Word) => (tailB(w) === b ? 1 : look.includes(headB(w)) ? 2 : near.has(headB(w)) ? 3 : [...w.k].some((ch) => baseOf(ch) === b) ? 4 : 0);
  const cand = WORDS.filter((w) => headB(w) !== b && !used.has(w.k) && w.k !== prev).map((w) => ({ w, why: whyOf(w), r: rand() * 3 }));
  const heads = new Set([b]);
  const times = [0, 0, 0, 0, 0];
  while (hand.length < 4) {
    let top: (typeof cand)[number] | null = null;
    let topV = -Infinity;
    for (const c of cand) {
      if (heads.has(headB(c.w))) continue;
      const v = [0, 3, 3, 2, 1][c.why] + c.r - (c.why ? 2.5 * times[c.why] : 0);
      if (v > topV) [top, topV] = [c, v];
    }
    if (!top) break;
    heads.add(headB(top.w));
    times[top.why]++;
    hand.push(top.w);
  }
  return shuffle(hand, rand);
}

/** しろの 番：言う ことば（null は「こまった…」） */
export function shiroPick(prev: string, used: ReadonlySet<string>, n: number, rand: Rand): Word | null {
  const any = shiroCan(prev, used);
  if (!any.length) return null;
  // SAFE_UNTIL までは、あなたの つぎの 札にも、しろが また つづけられる ものが ある ことばを えらぶ（なければ そのまま）
  const deep = n < SAFE_UNTIL ? any.filter((w) => nextOf(w.k, plus(used, w.k)).some((p) => shiroCan(p.k, plus(plus(used, w.k), p.k)).length > 0)) : any;
  const can = deep.length ? deep : any;
  if (n >= TIRED_FROM && rand() < Math.min(0.5, 0.12 + 0.06 * (n - TIRED_FROM))) return null;
  const fun = can.filter((w) => w.f);
  if (fun.length && rand() < 0.35) return pick(fun, rand);
  // あなたが つづけやすい ことばを 少し えらびやすく
  const wt = can.map((w) => 1 + Math.min(3, nextOf(w.k, plus(used, w.k)).length) * 0.5);
  let r = rand() * wt.reduce((a, x) => a + x, 0);
  for (let i = 0; i < can.length; i++) if ((r -= wt[i]) < 0) return can[i];
  return can[can.length - 1];
}
