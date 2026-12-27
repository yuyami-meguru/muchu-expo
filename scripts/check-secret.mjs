// ひみつのホーム（開催日の次の日 11/29 の 0:00 から）と、パンフの QR の転送先を確かめる（手元の next dev に向けて実行）。
//   npm run dev のあとで  npm run check:secret
// 時刻は手元だけのクッキー dev-now（ミリ秒の数）で変える（本番では読まないので、本番には向けない）。
import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3470";

let failed = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "OK " : "NG "} ${name}${extra ? `  (${extra})` : ""}`);
  if (!cond) failed++;
}

const at = (s) => Date.parse(s);
const get = async (path, now) => (await fetch(BASE + path, { cache: "no-store", headers: now === undefined ? {} : { cookie: `dev-now=${now}` } })).text();

// 当日のうちは、ふだんのホーム
const day = await get("/", at("2026-11-28T15:00:00+09:00"));
check("11/28 の 15:00 は、ふだんのホーム", !day.includes("ひみつのホーム") && day.includes("夢中万博って"));
const last = await get("/", at("2026-11-28T23:59:59+09:00"));
check("11/28 の 23:59 まで、ふだんのホーム", !last.includes("ひみつのホーム") && last.includes("夢中万博って"));

// 次の日の 0:00 から、ひみつのホーム
const next = await get("/", at("2026-11-29T00:00:00+09:00"));
check("11/29 の 0:00 から、ひみつのホーム", next.includes("ひみつのホーム") && next.includes("ありがとう！") && !next.includes("夢中万博って"));
check("11/29 は「きのうは」", next.includes("きのうは") && next.includes("エンカレ夢中万博に来てくださり"));
check("「終わった次の日から開いた人だけ」と書いてある", next.includes("終わった次の日から開いた人だけが見られる"));
check("白いバンダナと［色をつける］がある", next.includes("同じ白から") && next.includes("色をつける") && next.includes("スタートは、みんな同じ白から"));
check("あの日のきろくと、当日のページへの入口がある", next.replaceAll("<wbr/>", "").includes("あの日のきろく") && next.includes('href="/shops"') && next.includes('href="/map"'));
const data = JSON.parse(readFileSync(new URL("../.data/dev.json", import.meta.url), "utf8"));
// 手元のデータ（.data/dev.json）のお店は「id → 中身（JSON の文字か、そのままの形）」
const shops = Object.values(data.shop ?? {})
  .map((v) => (typeof v === "string" ? JSON.parse(v) : v))
  .filter((s) => !s.hidden);
// v0.32.0：数は 0 から数え上がる（CountUp）が、HTML には初めから本当の数が入っている
check("きろくのお店・出し物の数が、表に出しているお店の数", shops.length > 0 && new RegExp(`<b[^>]*>${shops.length}</b>`).test(next), `${shops.length} 件`);

// その先の日は「11 月 28 日は」
const later = await get("/", at("2026-12-05T10:00:00+09:00"));
check("11/30 から先は「11 月 28 日は」", later.includes("ひみつのホーム") && later.includes("11 月 28 日は") && !later.includes("きのうは"));

// ほかのページは、次の日もそのまま
check("次の日も、お店・出し物のページが開く", (await get("/shops", at("2026-11-29T09:00:00+09:00"))).includes("お店・出し物"));
check("次の日も、マップが開く", (await get("/map?area=f2", at("2026-11-29T09:00:00+09:00"))).includes("知育館 2階"));

// v0.52.0：下の タブの まんなか（2026-12-15 ユーザー「新しく真ん中の予定をゲームに変更して見やすさを上げよっか」）。
// 当日までは「予定」（タイムテーブル）、ひみつのホームの ころ（11/29 から）は「ゲーム」（/games＝遊びの 一覧）
const navOf = (html, cls) => [...((html.match(new RegExp(`<nav class="${cls}"[\\s\\S]*?</nav>`)) ?? [""])[0].matchAll(/href="([^"]*)"/g))].map((m) => m[1]);
const tabsDay = navOf(day, "shell-tabs");
check("当日は、下の タブの まんなかが「予定」", tabsDay[2] === "/schedule" && !tabsDay.includes("/games"), tabsDay.join(" "));
const tabsNext = navOf(next, "shell-tabs");
check("11/29 から、下の タブの まんなかが「ゲーム」", tabsNext[2] === "/games" && !tabsNext.includes("/schedule") && tabsNext.length === 5, tabsNext.join(" "));
check("11/29 から、上の メニューも「ゲーム」", navOf(next, "shell-pnav").includes("/games") && !navOf(next, "shell-pnav").includes("/schedule"));
check("11/29 からも、タイムテーブルは いちばん下の 案内から 開ける", next.includes('href="/schedule"') && (await get("/schedule", at("2026-12-05T10:00:00+09:00"))).includes("TIME TABLE"));
const gamesBefore = await fetch(BASE + "/games", { cache: "no-store", redirect: "manual", headers: { cookie: `dev-now=${at("2026-11-28T15:00:00+09:00")}` } });
check("当日は、ゲームの ページは ホームへ", gamesBefore.status >= 300 && gamesBefore.status < 400 && new URL(gamesBefore.headers.get("location") ?? "", BASE).pathname === "/", `${gamesBefore.status}`);
const menuData = readFileSync(new URL("../src/app/(public)/_components/secret-menu-data.ts", import.meta.url), "utf8");
const menuHrefs = [...menuData.matchAll(/href: "(#hs-[a-z]+-h)"/g)].map((m) => m[1]);
const gamesDec = await get("/games", at("2026-12-20T10:00:00+09:00"));
const decLinks = new Set([...gamesDec.matchAll(/<a [^>]*class="gm-card"[^>]*>/g)].map((m) => (m[0].match(/href="\/(#hs-[a-z]+-h)"/) ?? [])[1]).filter(Boolean));
check("ゲームの ページが 開く（見出し・タイトル）", gamesDec.includes('<h1 class="gm-h1">ゲーム</h1>') && gamesDec.includes("<title>ゲーム | "));
check("ゲームの ページに、メニューの 遊びが ぜんぶ（12 月は まども）", menuHrefs.length === 79 && menuHrefs.every((h) => decLinks.has(h)) && decLinks.size === 79, `メニュー ${menuHrefs.length}・ページ ${decLinks.size}`);
check("12 月は「ぜんぶで 79 こ」", gamesDec.includes("ぜんぶで 79 こ。"));
check("なかまごとの まとまり（しろ・うごく・考える・つくる・音・そのほか）", ["しろ", "うごく", "考える", "つくる", "音", "そのほか"].every((n, i) => gamesDec.includes(`id="gm-${["shiro", "move", "think", "make", "sound", "else"][i]}-h"`) && gamesDec.includes(n)));
check("いちばん 新しい 遊び（v0.54.0 の 2 こ）と［まよったら おまかせ］", gamesDec.includes("いちばん 新しい 遊び") && ["hs-jk", "hs-hm"].every((id) => gamesDec.includes(`/#${id}-h`)) && gamesDec.includes("まよったら"));
check("どの 遊びにも 1 文の 説明", (gamesDec.match(/class="gm-desc"><span/g) ?? []).length === (gamesDec.match(/class="gm-desc"/g) ?? []).length);
const gamesJan = await get("/games", at("2027-01-10T10:00:00+09:00"));
check("1/10 は まどが なくて「ぜんぶで 78 こ」・NEW は なし", gamesJan.includes("ぜんぶで 78 こ。") && !gamesJan.includes("/#hs-ad-h") && !gamesJan.includes('class="gm-new"') && !gamesJan.includes("いちばん 新しい 遊び"));
const nf = await get("/no-such-page-v053", at("2026-12-05T10:00:00+09:00"));
check("見つからない ページでも、下の タブは「ゲーム」", navOf(nf, "shell-tabs")[2] === "/games");
// v0.53.0：ゲームの ページの ☆（おきにいり）・トロフィー・いちばん 下の にらめっこ、ない ページ（404）の まいごの しろ
check("ゲームの ページの カードに、☆（おきにいり）が 1 つずつ（リンクの 外）", (gamesDec.match(/<\/a><button type="button" class="gm-star"/g) ?? []).length === (gamesDec.match(/class="gm-card"/g) ?? []).length);
check("ゲームの ページに「おきにいりと さいきん」の 帯と、いちばん 下の にらめっこ", gamesDec.includes("おきにいりと さいきん") && gamesDec.includes('class="gm-nira"') && gamesDec.indexOf('class="gm-nira"') > gamesDec.indexOf('id="gm-else-h"'));
{
  // ひみつ → その 遊び（secret-where.ts）。トロフィー（ゲームの ページ）と、ノートの ヒントの 行き先
  const src = (f) => readFileSync(new URL(`../src/app/(public)/_components/${f}`, import.meta.url), "utf8");
  const ids = [...src("secret-found.ts").matchAll(/\{ id: "([a-z0-9-]+)", name:/g)].map((m) => m[1]);
  const defs = new Map([...src("secret-store.ts").matchAll(/kind: "([a-z0-9]+)", need: \d+, text: "[^"]*", href: "(#[a-z-]+)"/g)].map((m) => [m[1], m[2]]));
  const own = new Map([...(src("secret-where.ts").match(/const OWN[^=]*= \{([\s\S]*?)\n\};/) ?? ["", ""])[1].matchAll(/([a-z0-9]+): (?:"(#[a-z-]+)"|null)/g)].map((m) => [m[1], m[2] ?? ""]));
  const where = new Map(ids.map((id) => [id, own.has(id) ? own.get(id) : (defs.get(id) ?? "")]).filter((x) => x[1]));
  check("ひみつの 行き先の 表：書いて ある ひみつは、ぜんぶ ある", own.size > 20 && [...own.keys()].every((id) => ids.includes(id)), `${own.size} 件`);
  const none = menuHrefs.filter((h) => ![...where.values()].includes(h));
  check("トロフィー：12 月の まど と ひみつのノートの ほかは、どの 遊びにも ひみつが ある", none.sort().join(" ") === "#hs-ad-h #hs-nb-h", none.join(" "));
  const go = [...later.matchAll(/<a class="hs-nb-row is-go" href="(#[a-z-]+)"/g)].map((m) => m[1]);
  const dead = go.filter((h) => !later.includes(`id="${h.slice(1)}"`));
  check("ノートの 未発見の ヒントから、その 遊びへ 行ける（行き先が ページに ある）", go.length === where.size && dead.length === 0, `${go.length} 件 ${dead.join(" ")}`);
}
check("ない ページ（404）に、まいごの しろ", nf.includes('class="nf-lost"') && nf.includes("まいごの しろと いっしょに、ホームへ かえる") && nf.includes("ページが見つかりません"));

// v0.28.0：サイトのあゆみ（/history）。CHANGELOG.md の版がすべて載っていること・入口があること
const hist = await get("/history");
const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const versions = [...changelog.matchAll(/^## v(\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
check("サイトのあゆみが開く", hist.includes("あゆみ") && hist.includes("更新の記録") && hist.includes("大事にしたこと"));
const missing = versions.filter((v) => !hist.includes(`v${v}<`));
check("CHANGELOG.md の版が、サイトのあゆみにすべて載っている", versions.length > 0 && missing.length === 0, missing.length ? `ない版：${missing.join("・")}` : `${versions.length} 版`);
check("いまの版（package.json）が、サイトのあゆみに載っている", hist.includes(`v${pkg.version}<`), `v${pkg.version}`);
// （ページの中身の受け渡し（RSC）には、見つからないときの画面の枠が入るので、描いた HTML の class で見る）
check("サイトのあゆみには、万博のまわりの枠（下のメニュー）が無い", !hist.includes('class="shell-tabs"'));
const homeNow = await get("/", at("2026-11-28T15:00:00+09:00"));
check("いちばん下の帯の版の番号から、サイトのあゆみへ行ける", homeNow.includes('href="/history"'));
check("ひみつのホームから、サイトのあゆみへ行ける", next.includes('href="/history"') && next.includes("サイトのあゆみ"));

// v0.29.0：サイトのあゆみの「当日の数字」（数は src/app/history/day-data.ts）
check("サイトのあゆみに「当日の数字」の章がある", hist.includes("当日の数字") && hist.includes("On the day"));
check("当日の数字：大きな数（約 82 台・約 154 台・9,735 回・26 台）", hist.includes("約</span>82<") && hist.includes("約</span>154<") && hist.includes(">9,735<") && hist.includes(">26<"));
check("当日の数字：15 分ごとの棒グラフ（40 本）と、表で見る", hist.includes('class="hx-chart"') && (hist.match(/<li class="(?:is-open)?"><i style="height:/g) ?? []).length === 40 && hist.includes("表で見る") && hist.includes("13:45〜14:00"), `棒 ${(hist.match(/<li class="(?:is-open)?"><i style="height:/g) ?? []).length} 本`);
check("当日の数字：本番（10:00〜14:00）の棒は 16 本", (hist.match(/<li class="is-open"><i style="height:/g) ?? []).length === 16);
check("当日の数字：端末の種類とよく開かれたページ", hist.includes("開いた端末の種類") && hist.includes("iPhone") && hist.includes("よく開かれたページ") && hist.includes("夢中アワード"));
check("当日の数字：使っているサービスの名前を書かない", !/Firewall|ファイアウォール/.test(hist));
// v0.29.1：アンケートは実行委員の画面の回答の件数。夢中アワードの票の数は出さない（ユーザー「票数は内緒件数ぐらいだけ」）
// v0.31.1：ためしの回答 2 件を消したあとの昼の数（60 件）。時点を「朝まで」から「昼まで」に
check("当日の数字：アンケートの回答の件数（11/29 の昼まで）", hist.includes("アンケートの回答") && hist.includes("11/29 の昼まで") && !hist.includes("11/29 の朝まで"));
check("当日の数字：夢中アワードの票の数は出さない", !/票数|\d+\s*票/.test(hist));
check("ひみつのホームの入口の説明に「当日のアクセスの数字」", next.includes("当日のアクセスの数字"));

// v0.29.0：サイト制作の表記は「AVERIX（エンカレ祭実行委員会）」（ユーザー「作成をAVERIX（エンカレ祭実行委員会）に変更しよう」）
check("いちばん下の 1 行が「サイト制作：AVERIX（エンカレ祭実行委員会）」", homeNow.includes("サイト制作：AVERIX（<!-- -->エンカレ祭実行委員会<!-- -->）") || homeNow.includes("サイト制作：AVERIX（エンカレ祭実行委員会）"));
check("いちばん下の帯のロゴのあとに「（エンカレ祭実行委員会）」", homeNow.includes('aria-label="サイト制作 AVERIX（エンカレ祭実行委員会）。AVERIX のサイトへ（別の画面で開きます）"'));
check("サイトのあゆみのクレジットも「AVERIX（エンカレ祭実行委員会）」", /AVERIX<span class="sr-only">（別の画面で開きます）<\/span><\/a>（<!-- -->エンカレ祭実行委員会<!-- -->）/.test(hist) || hist.includes("</a>（エンカレ祭実行委員会）"));
const login = await get("/staff/login");
check("実行委員の入口のクレジットも同じ", login.includes("サイト制作 AVERIX（エンカレ祭実行委員会）"));

// v0.30.0：館内の地図の QR はホームへ（ユーザー「館内のフロアマップのQRは全部勝手にホームに飛ぶようにしよう！」）
//   各階の案内の紙の QR（/map?area=<階>）→ proxy.ts が /?qr=<階> へ。パンフ 2 階・3 階の QR → GitHub Pages の転送が /?qr=f2・f3 へ
const qrScan = { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none" };
const mapReq = (path, headers) => fetch(BASE + path, { redirect: "manual", cache: "no-store", headers });
const s1 = await mapReq("/map?area=f2", qrScan);
check("各階の案内の紙の QR（カメラから /map?area=f2）は、ホーム /?qr=f2 へ", s1.status === 307 && /\/\?qr=f2$/.test(s1.headers.get("location") ?? ""), `${s1.status} ${s1.headers.get("location")}`);
const s2 = await mapReq("/map?area=f4", { ...qrScan, "sec-fetch-site": "cross-site" });
check("ほかのサイト（前の転送など）から来た 4 階の地図も、ホームへ", s2.status === 307 && /\/\?qr=f4$/.test(s2.headers.get("location") ?? ""), `${s2.status}`);
const s3 = await mapReq("/map?area=f2", { ...qrScan, "sec-fetch-site": "same-origin" });
check("サイトの中から開いた 2 階の地図は、そのまま", s3.status === 200 && (await s3.text()).includes("知育館 2階"), `${s3.status}`);
const s4 = await mapReq("/map?area=f3", { ...qrScan, referer: `${BASE}/map` });
check("このサイトのページから来た 3 階の地図は、そのまま", s4.status === 200, `${s4.status}`);
// 画面の中の読みこみは fetch（Sec-Fetch-Dest: empty）。Next 自身が ?_rsc を付けに 307 を返すことはあるが、ホームへは移さない
const s5 = await mapReq("/map?area=f2", { "sec-fetch-dest": "empty", "sec-fetch-mode": "cors", "sec-fetch-site": "same-origin", rsc: "1" });
check("画面の中の読みこみ（階の切りかえ）は、ホームへ移さない", !(s5.headers.get("location") ?? "").includes("qr="), `${s5.status} ${s5.headers.get("location") ?? ""}`);
const s6 = await mapReq("/map", qrScan);
check("外の地図（/map）は、カメラから開いてもそのまま", s6.status === 200, `${s6.status}`);
const s7 = await mapReq("/map?area=f2", {});
check("見分けの印が無い読みこみ（古い端末・スクリプト）は、そのまま地図", s7.status === 200, `${s7.status}`);
for (const [dir, area] of [["2f", "f2"], ["3f", "f3"]]) {
  const html = readFileSync(new URL(`../docs/${dir}/index.html`, import.meta.url), "utf8");
  check(`パンフの QR の転送 docs/${dir}/ は、ホーム（/?qr=${area}）へ`, html.includes(`averix.jp/?qr=${area}"`) && !html.includes("map?area="));
}

// v0.30.0：ひみつのホームを開いたときの演出（白紙から 8 色がにじんで広がる）。はじめてのとき・QR から来たときだけ
check("はじめて開いたひみつのホームには、白紙の演出がある", next.includes('class="hs-open"') && next.includes("白紙のページに、") && next.includes("新しい物語が奏でられる。"));
const cookieAt = (extra) => ({ cookie: `dev-now=${at("2026-11-29T10:00:00+09:00")}; ${extra}` });
const seenHome = await (await fetch(BASE + "/", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("もう見た人（クッキー hs-opened）には、演出を出さない", seenHome.includes("ひみつのホーム") && !seenHome.includes('class="hs-open"'));
const qrHome = await (await fetch(BASE + "/?qr=f2", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("館内の地図の QR から来たとき（?qr=）は、もう見ていても出す", qrHome.includes('class="hs-open"'));
check("当日のふだんのホームには、演出が無い", !day.includes('class="hs-open"'));

// v0.32.0：演出を何回でも・8 つの演出（ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」）
const pat = (html) => /class="hs-open"[^>]*data-pattern="([a-z]+)"/.exec(html)?.[1] ?? /data-pattern="([a-z]+)"[^>]*class="hs-open"/.exec(html)?.[1] ?? "";
check("はじめての人の演出は「にじみ」", pat(next) === "nijimi", pat(next));
const others = [];
for (let k = 0; k < 6; k++) {
  const h = await (await fetch(BASE + "/", { cache: "no-store", headers: cookieAt("hs-last=nijimi") })).text();
  others.push(pat(h));
}
check("前に「にじみ」を見た人には、ちがう演出をおまかせで", others.every((x) => x && x !== "nijimi" && x !== "arigato"), others.join("・"));
check("おまかせは、毎回同じではない（6 回で 2 種類以上）", new Set(others).size >= 2, `${new Set(others).size} 種類`);
const every = await (await fetch(BASE + "/", { cache: "no-store", headers: cookieAt("hs-opened=1; hs-every=1; hs-last=sumi") })).text();
check("［開くたびに演出を見る］の人には、もう見ていても出す", every.includes('class="hs-open"') && pat(every) !== "sumi", pat(every));
const NAMES = ["にじみ", "すみながし", "しぼり染め", "紙ふぶき", "ドット", "五線譜", "ページ", "しゃぼん玉"];
// v0.52.0：演出の カードの 題名には style="--n:…"（字の 数）が つく。属性が あっても なくても 名前を さがす
const patNameRe = (x) => new RegExp(`class="hs-pat-name"(?: style="[^"]*")?>${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`);
const hasPat = (html, x) => patNameRe(x).test(html);
check("白紙の演出の部屋に、8 つの演出のカード", next.includes("白紙の演出") && NAMES.every((x) => hasPat(next, x)), NAMES.filter((x) => !hasPat(next, x)).join("・"));
check("部屋に［おまかせで見る］［8 つつづけて見る］［音を出す］［開くたびに演出を見る］", ["おまかせで見る", "8 つつづけて見る", "音を出す", "このページを開くたびに、演出を見る"].every((x) => next.includes(x)));
check("9 つ目の演出は、はじめは閉じている（ひみつのノートで開く）", next.includes("9 つ目の演出") && !hasPat(next, "ありがとう"));
const BD = ["赤のバンダナ（ド）", "オレンジのバンダナ（レ）", "黄のバンダナ（ミ）", "緑のバンダナ（ファ）", "水色のバンダナ（ソ）", "青のバンダナ（ラ）", "紫のバンダナ（シ）", "ピンクのバンダナ（ド）"];
check("白いバンダナが楽器（8 枚のボタン・ドレミファソラシド）", BD.every((x) => next.includes(`aria-label="${x}"`)));
check("バンダナの「もっと遊ぶ」（おてほん・録音・メロディを送る）", ["もっと遊ぶ", "おてほんを聞く", "録音する", "メロディを送る"].every((x) => next.includes(x)));
check("表紙の小物が押せる（6 つ）と、札のボタン", ["トロフィー（押すと光る）", "ギター（押すと鳴る）", "王冠（押すと回る）", "ボール（押すとはねる）", "音符（押すと歌う）", "スケボー（押すと走る）"].every((x) => next.includes(`aria-label="${x}"`)) && /<button[^>]*class="hs-badge hs-badge-btn"/.test(next));
check("白紙のキャンバス・夢中いろみくじ・ひみつのノートがある", ["白紙のキャンバス", "夢中いろみくじ", "ひみつのノート"].every((x) => next.includes(x)));
check("ひみつのノート：ひみつは 134 こ、15 こで 9 つ目の演出", next.includes("ひみつが 134 こ") && next.includes("あと 15 こ見つけると"));
// v0.33.0：3 周目（ユーザー「3 周目も足す」）
check("部屋に［いっしょに奏でる］", next.includes("いっしょに奏でる"));
check("バンダナに［まねっこメロディ］", next.includes("まねっこメロディ"));
check("ひみつのノートに 3 周目のひみつ（まねっこ名人・いっしょに奏でる・空のひみつ）", ["まねっこ名人", "いっしょに奏でる", "空のひみつ"].every((x) => next.includes(x)));
// v0.34.0：4 周目（ユーザー「4 周目も足す」）
// v0.35.0：メニューに「夢中リズム」「みんなの数」を足して 10 こ
// v0.36.0：みんなの数の代わりに「夢中カプセル」
// v0.38.0：夢中ジャンプ・ひみつの放送局を足して 12 こ（12 月は「12 月のまど」も前に足して 13 こ）
// v0.39.0：フォトフレームを足して 13 こ（12 月は 14 こ）
// v0.40.0：しろのぼうけん・紙ずもう・白紙ふくわらいを足して 16 こ（12 月は 17 こ）
// v0.41.0：まちがいさがし・夢中万博クイズ・タイムカプセルを足して 19 こ（12 月は 20 こ）
// v0.42.0：だるまさんがころんだ・白紙きりえ・夢中万博すごろくを足して 22 こ（12 月は 23 こ）
// v0.43.0：しろのおきがえ・5 びょうチャレンジ・あっちむいてホイを足して 25 こ（12 月は 26 こ）
// v0.44.0：しろのおへや・白紙リバーシ・しろの花だんを足して 28 こ（12 月は 29 こ）
// v0.45.0：しろのおでかけ・紙だまゴルフ・いろかさね・白紙ロジックを足して 32 こ（12 月は 33 こ）
// v0.46.0：しろのつりぼり・紙つみタワー・パラパラ工房・しろのなぞときを足して 36 こ（12 月は 37 こ）
// v0.47.0：ドレミ あてっこ・白紙ピンボール・白紙めいろ・しろと しりとりを足して 40 こ（12 月は 41 こ）
// v0.48.0：クレープやさん・紙けんだま・紙ひこうき・白紙ごま・白紙せんろ・しろと かるたを足して 46 こ（12 月は 47 こ）
// v0.49.0：白紙だこ・はねつき・おはじき・おせちの じゅうばこ・タングラム・ねんがじょうを足して 52 こ（12 月は 53 こ）
// v0.50.0：まねっこ ドレミ・もちつき・だるまおとし・ひとふで・どこかな？・ゆきだるまを足して 58 こ（12 月は 59 こ）
// v0.51.0：かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケーを足して 64 こ（12 月は 65 こ）
// v0.52.0：おおそうじ・スケート・コップけんばん・たけとんぼ・はんこ・だんごやを足して 70 こ（12 月は 71 こ）
// v0.53.0：でんしゃ・もぐら・まんげきょう・かげえ・ねこが ねてるよ・てじなを足して 76 こ（12 月は 77 こ）
// v0.54.0：じょやの かね・しろと はつもうでを足して 78 こ（12 月は 79 こ）
const MENU_IDS = ["hs-th-h", "hs-card-h", "hs-kc-h", "hs-ro-h", "hs-ok-h", "hs-od-h", "hs-un-h", "hs-cr-h", "hs-yd-h", "hs-sk-h", "hs-pr-h", "hs-fs-h", "hs-band-h", "hs-st-h", "hs-mb-h", "hs-rh-h", "hs-oa-h", "hs-mn-h", "hs-mo-h", "hs-gs-h", "hs-kb-h", "hs-jp-h", "hs-mg-h", "hs-sm-h", "hs-hy-h", "hs-oh-h", "hs-dr-h", "hs-do-h", "hs-ah-h", "hs-kd-h", "hs-mr-h", "hs-hn-h", "hs-pg-h", "hs-tw-h", "hs-pb-h", "hs-hk-h", "hs-tb-h", "hs-tk-h", "hs-paint-h", "hs-fr-h", "hs-ng-h", "hs-kg-h", "hs-hc-h", "hs-fk-h", "hs-kr-h", "hs-og-h", "hs-pp-h", "hs-gm-h", "hs-my-h", "hs-mk-h", "hs-cp-h", "hs-mt-h", "hs-ks-h", "hs-dg-h", "hs-mc-h", "hs-dk-h", "hs-lg-h", "hs-tn-h", "hs-ke-h", "hs-mz-h", "hs-nk-h", "hs-hf-h", "hs-sn-h", "hs-ko-h", "hs-os-h", "hs-qz-h", "hs-sg-h", "hs-rv-h", "hs-nz-h", "hs-tj-h", "hs-sr-h", "hs-kt-h", "hs-bc-h", "hs-tc-h", "hs-gd-h", "hs-nb-h", "hs-jk-h", "hs-hm-h"];
check("遊び場のメニュー（78 の行き先）", next.includes("遊び場のメニュー") && MENU_IDS.every((x) => next.includes(`href="#${x}"`)));
check("メニューの行き先の見出しが、ページにある", MENU_IDS.every((x) => next.includes(`id="${x}"`)), MENU_IDS.filter((x) => !next.includes(`id="${x}"`)).join("・"));
check("白紙のメッセージカード（8 つのことば・［カードを送る］）", next.includes("白紙のメッセージカード") && next.includes("夢中をありがとう") && next.includes("カードを送る"));
const cardHome = await (await fetch(BASE + "/?hs=page&m=6", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("届いたカード（/?hs=page&m=6）は、白紙にことばを出す", pat(cardHome) === "page" && cardHome.includes("メッセージカードが届きました") && cardHome.includes('class="hs-open-msg">夢中をありがとう<'));
const badCard = await (await fetch(BASE + "/?hs=page&m=9", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("ことばの番号がちがうカード（m=9）は、ふつうの白紙の文", pat(badCard) === "page" && !badCard.includes("メッセージカードが届きました") && badCard.includes("白紙のページに、"));
check("ひみつのノートに 4 周目のひみつ（オルゴール職人・ドット絵あわせ・白紙のカード・また来たよ）", ["オルゴール職人", "ドット絵あわせ", "白紙のカード", "また来たよ"].every((x) => next.includes(x)));
// v0.35.0：5 周目（ユーザー「5 周目も足す」）
check("夢中リズムの章と、ひみつ「リズム名人」", next.includes("夢中リズム") && next.includes("リズム名人"));
// v0.36.0：6 周目（ユーザー「6 周目も足す」）
check("夢中カプセルの章と、6 周目のひみつ（自分の曲で・夢中カプセル・ずかん半分）", next.includes("夢中カプセル") && ["自分の曲で", "ずかん半分"].every((x) => next.includes(x)));
// v0.37.0：7 周目（ユーザー「7 周目も足す」）
check("きょうのおねがいの章（メニューのすぐ下。日づけで決まる中身は、画面で読む）", next.includes('id="hs-ms-h"') && next.includes("毎日 3 つの") && next.indexOf('id="hs-ms-h"') > next.indexOf("遊び場のメニュー") && next.indexOf('id="hs-ms-h"') < next.indexOf('id="hs-th-h"') && next.includes("hs-ms-card is-wait"));
check("ひみつのノートに「きょうのおねがい」、夢中カプセルに +1 回のこと", next.includes("きょうのおねがいを、3 つともかなえる") && /かなえた日は 4\s回/.test(next));
check("ひみつのノートに、認定証の予告（ぜんぶ 134 こで『夢中万博マスター』。はじめは あと 134 こ）", next.includes("ひみつの認定証") && next.includes("夢中万博マスター』の") && next.includes("あと <b>134</b> こ"));
check("右下の［メニュー］は、はじめは出さない（inert）", /<button[^>]*class="hs-fab"[^>]*inert=""/.test(next) || /<button[^>]*inert=""[^>]*class="hs-fab"/.test(next));
check("ひみつのノートに称号（はじめは「白紙のたまご」）", next.includes("いまの称号") && next.includes("白紙のたまご") && next.includes("白紙の見習い"));
check("状態の言葉に「まだ」を使わない（ひみつのホーム）", !/まだ(見て|ない|未)/.test(next));
// v0.38.0：8 周目（ユーザー「8 周目も足す」）
check("夢中ジャンプの章（夢中リズムの下）と、ひみつ「ジャンプ名人」", next.includes('id="hs-jp-h"') && next.indexOf('id="hs-jp-h"') > next.indexOf('id="hs-rh-h"') && next.includes("ジャンプ名人") && next.includes("夢中ジャンプで、100"));
check("ひみつの放送局の章と、見つけるまで名前を出さないひみつ（ある順番に流すと…？）", next.includes('id="hs-bc-h"') && next.includes("ある順番に流すと") && !next.includes("放送のおやくそく"));
check("12 月のまど：12 月（12/5）は、きょうのおねがいのすぐ下と、メニューのいちばん前", later.includes('id="hs-ad-h"') && later.includes("hs-ad-wait") && later.indexOf('id="hs-ad-h"') > later.indexOf('id="hs-ms-h"') && later.indexOf('id="hs-ad-h"') < later.indexOf('id="hs-th-h"') && later.indexOf('href="#hs-ad-h"') < later.indexOf('href="#hs-th-h"'));
check("12 月のまど：11 月（11/29）には出さない", !next.includes('id="hs-ad-h"') && !next.includes('href="#hs-ad-h"'));
// 出すのは日本時間の 12 月のあいだだけ（12/1 0:00 から 12/31 23:59 まで）
const adv = async (s) => (await get("/", at(s))).includes('id="hs-ad-h"');
const advEdges = [await adv("2026-11-30T23:59:59+09:00"), await adv("2026-12-01T00:00:00+09:00"), await adv("2026-12-31T23:59:59+09:00"), await adv("2027-01-01T00:00:00+09:00")];
check("12 月のまど：日本時間の 12/1 0:00 から 12/31 23:59 まで（1/1 にはしまう）", advEdges.join() === "false,true,true,false", advEdges.join("・"));
check("12 月のまどは、ひみつ（ノート）を増やさない（ほかの月に来た人も、ぜんぶ見つけられるように）", !later.includes("ひみつが 135 こ") && later.includes("ひみつが 134 こ"));
// v0.39.0：9 周目（ユーザー「9 周目も足す」）
check("しろをさがせ：メニューのすぐ下に、きょうのようすの札（中身は日づけと記録で決まるので、画面で読む）", next.includes('id="hs-hide"') && next.includes("「しろ」がかくれています") && next.indexOf('id="hs-hide"') > next.indexOf("遊び場のメニュー") && next.indexOf('id="hs-hide"') < next.indexOf('id="hs-ms-h"'));
check("あの日のフォトフレームの章（キャンバスの下）と、ひみつ「思い出のフレーム」", next.includes('id="hs-fr-h"') && next.indexOf('id="hs-fr-h"') > next.indexOf('id="hs-paint-h"') && next.includes("思い出のフレーム"));
check("白紙の演出の部屋に、おまけの演出（ゆき・はなび・かみひこうき・ぱらぱらまんが・ふうせん・くしゃくしゃ・しょうじ・かきぞめ・かざぐるま・まきもの・おりづる・とびだすえほん・まんげきょう・ドミノ・スクラッチ・ジグソー・あぶりだし・かげえ・かみしばい・ステンドグラス・すなえ・ししまい・からくりどけい・ひので・ツリー・ちょうちん・ひつじ・はつゆめ・ポップコーン・ししゅう）と［送る］", next.includes("おまけの演出も 30 こ。") && ["ゆき", "はなび", "かみひこうき", "ぱらぱらまんが", "ふうせん", "くしゃくしゃ", "しょうじ", "かきぞめ", "かざぐるま", "まきもの", "おりづる", "とびだすえほん", "まんげきょう", "ドミノ", "スクラッチ", "ジグソー", "あぶりだし", "かげえ", "かみしばい", "ステンドグラス", "すなえ", "ししまい", "からくりどけい", "ひので", "ツリー", "ちょうちん", "ひつじ", "はつゆめ", "ポップコーン", "ししゅう"].every((x) => hasPat(next, x) && next.includes(`aria-label="「${x}」をリンクで送る"`)));
// v0.52.0：題名に 字の 数（--n）。長い 題名だけ 字を 小さく して 1 行に おさめる（せまい 画面・文字を 大きく した とき）
{
  const cards = [...next.matchAll(/class="hs-pat-name" style="--n:([\d.]+)">([^<]+)</g)].map((m) => ({ n: Number(m[1]), name: m[2] }));
  const wrong = cards.filter((c) => Math.abs(c.n - ([...c.name].length + 0.3)) > 0.01 && Math.abs(c.n - ([...c.name].length + 1.9)) > 0.01);
  check("演出の カードの 題名に 字の 数（--n）が つく（長い 題名だけ 字を 小さく して 1 行に）", cards.length >= 36 && wrong.length === 0, `${cards.length} 枚・ちがう ${wrong.map((c) => c.name).join("・")}`);
  const hitsujiHint = /class="hs-pat-hint is-wakachi">白紙が もこもこの ひつじに。8.色の さくを とびこえて、雲に なる</.test(next);
  const nijimiHint = /class="hs-pat-hint">絵の具のしずくが、紙にじわじわにじむ</.test(next);
  check("ことばの 間を あけた 説明は 空白の 所で おる（is-wakachi）。あけない 説明は そのまま", hitsujiHint && nijimiHint, `ひつじ ${hitsujiHint}・にじみ ${nijimiHint}`);
}
check("［8 つつづけて見る］のまま（おまけは 8 つに数えない）と、ひみつ「おまけの白紙」「しろ、見つけた」", next.includes("8 つつづけて見る") && next.includes("おまけの白紙") && next.includes("しろ、見つけた"));
const giftYuki = await (await fetch(BASE + "/?hs=yuki", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出もリンクで送れる（/?hs=yuki）", pat(giftYuki) === "yuki" && giftYuki.includes("届いた演出「ゆき」"), pat(giftYuki));
// v0.40.0：10 周目（ユーザー「10 周目も足す」）
const order = (...ids) => ids.every((x, i) => next.includes(`id="${x}"`) && (i === 0 || next.indexOf(`id="${ids[i - 1]}"`) < next.indexOf(`id="${x}"`)));
check("しろのぼうけんの章（白いバンダナの下・オルゴールの上）と、ひみつ「8 つのおわり」", order("hs-band-h", "hs-st-h", "hs-mb-h") && next.includes("8 つのおわり") && next.includes("おわりを 8"));
check("紙ずもうの章（夢中ジャンプの下・キャンバスの上）と、ひみつ「よこづな」", order("hs-jp-h", "hs-sm-h", "hs-paint-h") && next.includes("よこづな") && next.includes("いちばん強い相手に勝つ"));
check("白紙ふくわらいの章（フォトフレームの下・みくじの上）と、ひみつ「ふくわらい名人」", order("hs-fr-h", "hs-fk-h", "hs-mk-h") && next.includes("ふくわらい名人"));
check("見つけるまで名前を出さないひみつ（ページがくずれる・ひみつのおわり）", next.includes("なにもない所を、すばやく 10") && next.includes("ひみつのおわり…？") && !next.includes("ページがくずれた") && !next.includes("まっしろのおわり"));
check("ひみつ「おまけの白紙」は、おまけの演出をぜんぶ見る", next.includes("おまけの演出を、ぜんぶ見る"));
const giftPlane = await (await fetch(BASE + "/?hs=hikouki", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("新しいおまけの演出もリンクで送れる（/?hs=hikouki）", pat(giftPlane) === "hikouki" && giftPlane.includes("届いた演出「かみひこうき」"), pat(giftPlane));
// v0.41.0：11 周目（ユーザー「11 周目も足す」）
check("まちがいさがし・夢中万博クイズの章（ドット絵あわせの下・あの日のきろくの上）と、ひみつ「まちがいさがし名人」「あの日マスター」", order("hs-mt-h", "hs-mc-h", "hs-qz-h", "hs-rec-h") && next.includes("まちがいさがし名人") && next.includes("あの日マスター"));
check("未来へのタイムカプセルの章（みんなの数の下・ひみつのノートの上）と、ひみつ「未来への白紙」", order("hs-tg-h", "hs-tc-h", "hs-nb-h") && next.includes("未来への白紙"));
check("大みそかのカウントダウンは、ふだんは出さない（サーバーでは何も描かない）", !next.includes('class="hs-ny') && !later.includes('class="hs-ny'));
const giftBalloon = await (await fetch(BASE + "/?hs=fusen", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「ふうせん」もリンクで送れる（/?hs=fusen）", pat(giftBalloon) === "fusen" && giftBalloon.includes("届いた演出「ふうせん」"), pat(giftBalloon));
// クイズの問題：答えはサイトに載っていることだけ（secret-quiz-data.ts）。形と、出してはいけない言葉を確かめる
{
  const src = readFileSync(new URL("../src/app/(public)/_components/secret-quiz-data.ts", import.meta.url), "utf8");
  const qs = [...src.matchAll(/a: \[("[^"]*"), ("[^"]*"), ("[^"]*"), ("[^"]*")\]/g)].map((m) => m.slice(1).map((x) => JSON.parse(x)));
  check("クイズの問題は 30 問以上、選択肢は 4 つで重ならない", qs.length >= 30 && qs.every((a) => new Set(a).size === 4), `${qs.length} 問`);
  // 説明のコメントは除いて、問題の文だけを見る
  const body = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  check("クイズに、銃・票・アンケートの数・状態の「まだ」を出さない", !/鉄砲|銃|ピストル|票|まだ/.test(body));
}
// v0.42.0：12 周目（ユーザー「12 周目も足す」＝「進めていいよ」）
check("だるまさんがころんだの章（紙ずもうの下・キャンバスの上）と、ひみつ「だるまさん名人」", order("hs-sm-h", "hs-dr-h", "hs-paint-h") && next.includes("だるまさん名人"));
check("白紙きりえの章（ふくわらいの下・みくじの上）と、ひみつ「きりえ職人」", order("hs-fk-h", "hs-kr-h", "hs-mk-h") && next.includes("きりえ職人"));
check("夢中万博すごろくの章（クイズの下・あの日のきろくの上）と、ひみつ「すごろくの 1 番」", order("hs-qz-h", "hs-sg-h", "hs-rec-h") && next.includes("すごろくの 1 番"));
check("見つけるまで名前を出さないひみつ（おるすばん・白紙のぬりえ）", next.includes("しばらく ほかのことをして もどると") && next.includes("紙に印刷しようとすると") && !next.includes("おるすばん") && !next.includes("白紙のぬりえ"));
check("ぬりえは画面の側で描く（サーバーの HTML に入れない）", !next.includes('class="hs-nurie'));
const giftShoji = await (await fetch(BASE + "/?hs=shoji", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「しょうじ」もリンクで送れる（/?hs=shoji）", pat(giftShoji) === "shoji" && giftShoji.includes("届いた演出「しょうじ」"), pat(giftShoji));
// v0.43.0：13 周目（ユーザー「13 周目も足す」）
check("しろのおきがえの章（カードの下・バンダナの上）と、ひみつ「おしゃれなしろ」", order("hs-card-h", "hs-kc-h", "hs-band-h") && next.includes("おしゃれなしろ"));
check("5 びょうチャレンジの章（ジャンプの下・紙ずもうの上）と、ひみつ「5 秒の名人」", order("hs-jp-h", "hs-mg-h", "hs-sm-h") && next.includes("5 秒の名人"));
check("あっちむいてホイの章（だるまさんの下・キャンバスの上）と、ひみつ「あっちむいて名人」", order("hs-dr-h", "hs-ah-h", "hs-paint-h") && next.includes("あっちむいて名人"));
check("見つけるまで名前を出さないひみつ（ぞろ目の時間・ゆらゆら）", next.includes("ぜんぶ同じときに 開くと") && next.includes("すばやく 上下に") && !next.includes("ぞろ目の時間") && !next.includes('>ゆらゆら<'));
check("クリスマスのプレゼントは、ふだん（とサーバーの HTML）には出さない", !next.includes('class="hs-xm') && !later.includes('class="hs-xm'));
const giftKaza = await (await fetch(BASE + "/?hs=kazaguruma", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「かざぐるま」もリンクで送れる（/?hs=kazaguruma）", pat(giftKaza) === "kazaguruma" && giftKaza.includes("届いた演出「かざぐるま」"), pat(giftKaza));
// v0.44.0：14 周目（ユーザー「14 周目も足す」）
check("しろのおへやの章（おきがえの下・バンダナの上）と、ひみつ「じぶんのへや」", order("hs-kc-h", "hs-ro-h", "hs-band-h") && next.includes("じぶんのへや"));
check("白紙リバーシの章（すごろくの下・あの日のきろくの上）と、ひみつ「リバーシ名人」", order("hs-sg-h", "hs-rv-h", "hs-rec-h") && next.includes("リバーシ名人"));
check("しろの花だんの章（タイムカプセルの下・ノートの上）と、ひみつ「花だんの達人」", order("hs-tc-h", "hs-gd-h", "hs-nb-h") && next.includes("花だんの達人"));
check("四つ葉のクローバー（かくれたひみつ）：見つけるまで名前を出さない", next.includes("花だんに 水を やっていると") && !next.includes("四つ葉のクローバー"));
const giftOri = await (await fetch(BASE + "/?hs=orizuru", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「おりづる」もリンクで送れる（/?hs=orizuru）", pat(giftOri) === "orizuru" && giftOri.includes("届いた演出「おりづる」"), pat(giftOri));
// v0.45.0：15 周目（ユーザー「15 周目も足す」）
check("しろのおでかけの章（おへやの下・バンダナの上）と、ひみつ「旅する しろ」", order("hs-ro-h", "hs-od-h", "hs-band-h") && next.includes("旅する しろ"));
check("紙だまゴルフの章（あっちむいてホイの下・キャンバスの上）と、ひみつ「ホールインワン」", order("hs-ah-h", "hs-pg-h", "hs-paint-h") && next.includes("ホールインワン"));
check("いろかさねの章（ドット絵あわせの下・まちがいさがしの上）と、ひみつ「8 色の かさね」", order("hs-mt-h", "hs-ks-h", "hs-mc-h") && next.includes("8 色の かさね"));
check("白紙ロジックの章（まちがいさがしの下・クイズの上）と、ひみつ「ロジックの達人」", order("hs-mc-h", "hs-lg-h", "hs-qz-h") && next.includes("ロジックの達人"));
check("見つけるまで名前を出さないひみつ（ページの下の しろ・コピーしろ・くるん・でんぱが ない！）", next.includes("もっと 下へ 行こうとすると") && next.includes("コピーすると…？") && next.includes("横向きに すると") && next.includes("また つながると") && !["ページの下の しろ", "コピーしろ", ">くるん<", "でんぱが ない"].some((x) => next.includes(x)));
check("行事の日のひみつ（かくさない）と、札は画面の側で描く（サーバーの HTML には、場所だけ）", next.includes("行事の日に 来る") && next.includes('class="hs-gy is-wait"') && !next.includes('class="hs-gy-in'));
check("メニューに、しぼりこみ（7 つ）と［まよったら おまかせ］", ["ぜんぶ", "しろ", "うごく", "考える", "つくる", "音", "そのほか"].every((x) => next.includes(`>${x}</button>`)) && next.includes("まよったら") && next.includes("おまかせ"));
check("ひみつのノートの見方（未発見 134・見つけた 0・ぜんぶ 134）と、はじめに出すのは 12 こ", next.includes(">未発見 134<") && next.includes(">見つけた 0<") && next.includes(">ぜんぶ 134<") && next.includes("もっと見る（あと 122"));
{
  // あとから組み立てる章：はじめの HTML は、見出しと説明だけ（中身は入れない）。見出しの字は、章のファイルと同じ
  const dir = new URL("../src/app/(public)/_components/", import.meta.url);
  const read = (f) => readFileSync(new URL(f, dir), "utf8");
  const loaders = [...read("secret-later.tsx").matchAll(/"(hs-[a-z]+)": \(\) => import\("\.\/([a-z-]+)"\)/g)].map((m) => ({ id: m[1], file: m[2] }));
  const data = read("secret-later-data.ts");
  const shells = (next.match(/class="hm-sec hs-lz hs-[a-z]+"/g) ?? []).length;
  check("あとから組み立てる章（74）の仮の章が、HTML に 1 つずつある", loaders.length === 74 && shells === 74 && loaders.every((x) => next.includes(`class="hm-sec hs-lz ${x.id}"`)), `${shells} 章`);
  const bad = loaders.filter(({ id, file }) => {
    const m = new RegExp(`"${id}": \\{ t: \\[([^\\]]*)\\]`).exec(data);
    const want = m ? JSON.parse(`[${m[1]}]`).join("") : "?";
    const src = read(`${file}.tsx`);
    const h = new RegExp(`<h2 [^>]*id="${id}-h"[^>]*>([\\s\\S]*?)</h2>`).exec(src)?.[1] ?? "";
    const got = h.replace(/<[^>]+>/g, "").replace(/\{"([^"]*)"\}/g, "$1").replace(/\\u00a0/g, "\u00a0").replace(/[ \n\t]+/g, "");
    return got !== want.replace(/ /g, "");
  });
  check("仮の章の見出しが、章のファイルの見出しと同じ", bad.length === 0, bad.map((x) => x.id).join("・"));
  const css = read("../secret-later.css");
  check("仮の章の地の色と高さが、74 章ぶんある", loaders.every((x) => css.includes(`.hs-lz.${x.id} {`)), loaders.filter((x) => !css.includes(`.hs-lz.${x.id} {`)).map((x) => x.id).join("・"));
  check("中身（リズムの舞台・カプセルの機械など）は、はじめの HTML に入れない", !/class="hs-(rh-stage|cp-mach|rv-board|sg-board|ro-view)/.test(next));
}
// v0.46.0：16 周目（ユーザー「16 周目も足す」）
check("しろのつりぼりの章（おでかけの下・バンダナの上）と、ひみつ「つり名人」", order("hs-od-h", "hs-fs-h", "hs-band-h") && next.includes("つり名人"));
check("紙つみタワーの章（ゴルフの下・キャンバスの上）と、ひみつ「てんじょうまで」", order("hs-pg-h", "hs-tw-h", "hs-paint-h") && next.includes("てんじょうまで"));
check("パラパラ工房の章（きりえの下・みくじの上）と、ひみつ「アニメ作家」", order("hs-kr-h", "hs-pp-h", "hs-mk-h") && next.includes("アニメ作家"));
check("しろのなぞときの章（リバーシの下・あの日のきろくの上）と、ひみつ「なぞときマスター」", order("hs-rv-h", "hs-nz-h", "hs-rec-h") && next.includes("なぞときマスター"));
check("見つけるまで名前を出さないひみつ（ルーペ・よるの しろ）", next.includes("画面を 大きく") && next.includes("ダークモードに 切りかえると") && !next.includes(">ルーペ<") && !next.includes("よるの しろ"));
const giftScratch = await (await fetch(BASE + "/?hs=scratch", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「スクラッチ」もリンクで送れる（/?hs=scratch）", pat(giftScratch) === "scratch" && giftScratch.includes("届いた演出「スクラッチ」"), pat(giftScratch));
// v0.47.0：17 周目（ユーザー「17 周目も足す」）
check("ドレミ あてっこの章（夢中リズムの下・ジャンプの上）と、ひみつ「ぜったい音感？」", order("hs-rh-h", "hs-oa-h", "hs-jp-h") && next.includes("ぜったい音感？"));
check("白紙ピンボールの章（タワーの下・キャンバスの上）と、ひみつ「ピンボール名人」", order("hs-tw-h", "hs-pb-h", "hs-paint-h") && next.includes("ピンボール名人"));
check("白紙めいろの章（ロジックの下・クイズの上）と、ひみつ「めいろの たつじん」", order("hs-lg-h", "hs-mz-h", "hs-qz-h") && next.includes("めいろの たつじん"));
check("しろと しりとりの章（なぞときの下・あの日のきろくの上）と、ひみつ「しりとり名人」", order("hs-nz-h", "hs-sr-h", "hs-rec-h") && next.includes("しりとり名人"));
// v0.48.0：18 周目（ユーザー「思いっきりすぐできるよ」）
check("しろの クレープやさんの章（おでかけの下・つりぼりの上）と、ひみつ「クレープ名人」", order("hs-od-h", "hs-cr-h", "hs-fs-h") && next.includes("クレープ名人"));
check("紙けんだまの章（あっちむいてホイの下・ゴルフの上）と、ひみつ「けんだま名人」", order("hs-ah-h", "hs-kd-h", "hs-pg-h") && next.includes("けんだま名人"));
check("とべ！紙ひこうきの章（ピンボールの下・キャンバスの上）と、ひみつ「そらの さんぽ」", order("hs-pb-h", "hs-hk-h", "hs-paint-h") && next.includes("そらの さんぽ"));
check("白紙ごまの章（パラパラ工房の下・みくじの上）と、ひみつ「白に もどる こま」", order("hs-pp-h", "hs-gm-h", "hs-mk-h") && next.includes("白に もどる こま"));
check("白紙せんろの章（めいろの下・クイズの上）と、ひみつ「しろの うんてんし」", order("hs-mz-h", "hs-sn-h", "hs-qz-h") && next.includes("しろの うんてんし"));
check("しろと かるたの章（しりとりの下・あの日のきろくの上）と、ひみつ「かるた名人」", order("hs-sr-h", "hs-kt-h", "hs-rec-h") && next.includes("かるた名人"));
check("見つけるまで名前を出さないひみつ（まんげつの よる・ふたごの しろ・ひとやすみ）", next.includes("まんまるの お月さまの 夜に") && next.includes("もう 1\u00a0つ ひらくと") && next.includes("ながい あいだ あそんでいると") && !next.includes("まんげつの よる") && !next.includes("ふたごの しろ") && !next.includes(">ひとやすみ<"));
// v0.49.0：19 周目（ユーザー「19 周目も足す」）
check("白紙だこの章（紙ひこうきの下・キャンバスの上）と、ひみつ「くもの うえの たこ」", order("hs-hk-h", "hs-tk-h", "hs-paint-h") && next.includes("くもの うえの たこ"));
check("しろと はねつきの章（けんだまの下・ゴルフの上）と、ひみつ「はねつき名人」", order("hs-kd-h", "hs-hn-h", "hs-pg-h") && next.includes("はねつき名人"));
check("しろと おはじきの章（紙ずもうの下・だるまさんがころんだの上）と、ひみつ「おはじき名人」", order("hs-sm-h", "hs-oh-h", "hs-dr-h") && next.includes("おはじき名人"));
check("おせちの じゅうばこの章（せんろの下・クイズの上）と、ひみつ「おせち名人」", order("hs-sn-h", "hs-os-h", "hs-qz-h") && next.includes("おせち名人"));
check("白紙タングラムの章（ロジックの下・めいろの上）と、ひみつ「かたちの たつじん」", order("hs-lg-h", "hs-tn-h", "hs-mz-h") && next.includes("かたちの たつじん"));
check("しろの ねんがじょうの章（フォトフレームの下・ふくわらいの上）と、ひみつ「ねんがじょう できた！」", order("hs-fr-h", "hs-ng-h", "hs-fk-h") && next.includes("ねんがじょう できた！"));
check("見つけるまで名前を出さないひみつ（メニューの なみ・きょう 3 回め）", next.includes("ひだりから じゅんばんに ぜんぶ おすと") && next.includes("なんども 来ると") && !next.includes("メニューの なみ") && !next.includes("きょう 3\u00a0回め"));
const giftSuna = await (await fetch(BASE + "/?hs=sunae", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「すなえ」もリンクで送れる（/?hs=sunae）", pat(giftSuna) === "sunae" && giftSuna.includes("届いた演出「すなえ」"), pat(giftSuna));
// v0.50.0：20 周目（ユーザー「20 周目も足す」）
check("まねっこ ドレミと しろと もちつきの章（あてっこの下・ジャンプの上）と、ひみつ「ドレミの まねっこ名人」「もちつき名人」", order("hs-oa-h", "hs-mn-h", "hs-mo-h", "hs-jp-h") && next.includes("ドレミの まねっこ名人") && next.includes("もちつき名人"));
check("白紙だるまおとしの章（だるまさんがころんだの下・あっちむいてホイの上）と、ひみつ「だるまおとし名人」", order("hs-dr-h", "hs-do-h", "hs-ah-h") && next.includes("だるまおとし名人"));
check("白紙ひとふでの章（めいろの下・せんろの上）と、ひみつ「ひとふでの たつじん」", order("hs-mz-h", "hs-hf-h", "hs-sn-h") && next.includes("ひとふでの たつじん"));
check("どこかな？の章（まちがいさがしの下・ロジックの上）と、ひみつ「さがしもの名人」", order("hs-mc-h", "hs-dk-h", "hs-lg-h") && next.includes("さがしもの名人"));
check("しろの ゆきだるまの章（クレープやさんの下・つりぼりの上）と、ひみつ「大きな ゆきだるま」", order("hs-cr-h", "hs-yd-h", "hs-fs-h") && next.includes("大きな ゆきだるま"));
check("ひみつ「ぜんぶ まわった」と、見つけるまで名前を出さないひみつ（ロケット しろ）", next.includes("ぜんぶ まわった") && next.includes("いっきに いちばん 上へ もどると") && !next.includes("ロケット しろ"));
const giftKara = await (await fetch(BASE + "/?hs=karakuri", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「からくりどけい」もリンクで送れる（/?hs=karakuri）", pat(giftKara) === "karakuri" && giftKara.includes("届いた演出「からくりどけい」"), pat(giftKara));
// v0.51.0：21 周目（ユーザー「21 周目も足す」）
check("しろの プレゼントくばりの章（ゆきだるまの下・つりぼりの上）と、ひみつ「よぞらの はいたつ」", order("hs-yd-h", "hs-pr-h", "hs-fs-h") && next.includes("よぞらの はいたつ"));
check("しろの がっしょうだんの章（もちつきの下・ジャンプの上）と、ひみつ「りんしょう」", order("hs-mo-h", "hs-gs-h", "hs-jp-h") && next.includes("りんしょうを さいごまで"));
check("しろと ホッケーの章（紙ずもうの下・おはじきの上）と、ひみつ「ホッケー名人」", order("hs-sm-h", "hs-hy-h", "hs-oh-h") && next.includes("ホッケー名人"));
check("白紙かきぞめの章（ねんがじょうの下・ふくわらいの上）と、ひみつ「かきぞめ名人」", order("hs-ng-h", "hs-kg-h", "hs-fk-h") && next.includes("かきぞめ名人"));
check("白紙おりがみの章（きりえの下・パラパラ工房の上）と、ひみつ「おりがみ名人」", order("hs-kr-h", "hs-og-h", "hs-pp-h") && next.includes("おりがみ名人"));
check("白紙ころころの章（せんろの下・おせちの上）と、ひみつ「ころころの たつじん」", order("hs-sn-h", "hs-ko-h", "hs-os-h") && next.includes("ころころの たつじん"));
check("しかけのひみつ「100 m の さんぽ」「8 の 日」「かくれんぼ名人」", next.includes("100\u00a0m の さんぽ") && next.includes("8 の つく 日に 来ると") && next.includes("かくれんぼ名人"));
const giftTree = await (await fetch(BASE + "/?hs=tree", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「ツリー」もリンクで送れる（/?hs=tree）", pat(giftTree) === "tree" && giftTree.includes("届いた演出「ツリー」"), pat(giftTree));
// v0.52.0：22 周目（ユーザー「22 周目も足す」）
check("しろの おおそうじの章（しろの おへやの下・おでかけの上）と、ひみつ「おそうじ名人」", order("hs-ro-h", "hs-ok-h", "hs-od-h") && next.includes("おそうじ名人"));
check("しろの スケートの章（ゆきだるまの下・プレゼントくばりの上）と、ひみつ「こおりの 8 の じ」", order("hs-yd-h", "hs-sk-h", "hs-pr-h") && next.includes("こおりの 8 の じ"));
check("しろの コップけんばんの章（がっしょうだんの下・ジャンプの上）と、ひみつ「コップの えんそうか」", order("hs-gs-h", "hs-kb-h", "hs-jp-h") && next.includes("コップの えんそうか"));
check("白紙たけとんぼの章（紙ひこうきの下・白紙だこの上）と、ひみつ「たけとんぼ名人」", order("hs-hk-h", "hs-tb-h", "hs-tk-h") && next.includes("たけとんぼ名人"));
check("白紙はんこの章（かきぞめの下・ふくわらいの上）と、ひみつ「はんこ職人」", order("hs-kg-h", "hs-hc-h", "hs-fk-h") && next.includes("はんこ職人"));
check("しろの だんごやの章（いろかさねの下・まちがいさがしの上）と、ひみつ「だんご名人」", order("hs-ks-h", "hs-dg-h", "hs-mc-h") && next.includes("だんご名人"));
check("しかけのひみつ「まいにちの しろ」「おうちの しろ」「しろの おんどく」", next.includes("まいにちの しろ") && next.includes("7\u00a0日 つづけて、このページに 来る") && next.includes("おうちの しろ") && next.includes("しろの おんどく"));
const giftHitsuji = await (await fetch(BASE + "/?hs=hitsuji", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「ひつじ」もリンクで送れる（/?hs=hitsuji）", pat(giftHitsuji) === "hitsuji" && giftHitsuji.includes("届いた演出「ひつじ」"), pat(giftHitsuji));
const giftYume = await (await fetch(BASE + "/?hs=hatsuyume", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「はつゆめ」もリンクで送れる（/?hs=hatsuyume）", pat(giftYume) === "hatsuyume" && giftYume.includes("届いた演出「はつゆめ」"), pat(giftYume));
// v0.53.0：23 周目（ユーザー「23 周目も足す」）
check("しろの でんしゃ うんてんの章（おでかけの下・クレープやさんの上）と、ひみつ「ていしゃ名人」", order("hs-od-h", "hs-un-h", "hs-cr-h") && next.includes("ていしゃ名人"));
check("もぐもぐ もぐらの章（紙けんだまの下・はねつきの上）と、ひみつ「もぐら名人」", order("hs-kd-h", "hs-mr-h", "hs-hn-h") && next.includes("もぐら名人"));
check("白紙まんげきょうの章（白紙ごまの下・メーカーの上）と、ひみつ「まんげきょう職人」", order("hs-gm-h", "hs-my-h", "hs-mk-h") && next.includes("まんげきょう職人"));
check("しろの かげえの章（タングラムの下・めいろの上）と、ひみつ「かげえ名人」", order("hs-tn-h", "hs-ke-h", "hs-mz-h") && next.includes("かげえ名人"));
check("ねこが ねてるよの章（めいろの下・ひとふでの上）と、ひみつ「しのびあし」", order("hs-mz-h", "hs-nk-h", "hs-hf-h") && next.includes("しのびあし"));
check("しろの てじなの章（なぞときの下・しりとりの上）と、ひみつ「てじなしの でし」", order("hs-nz-h", "hs-tj-h", "hs-sr-h") && next.includes("てじなしの でし"));
check("しかけのひみつ「まいごの しろ」「おおきな しろ」「にらめっこ」", next.includes("まいごの しろ") && next.includes("おおきな しろ") && next.includes("にらめっこ"));
const giftPop = await (await fetch(BASE + "/?hs=popcorn", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「ポップコーン」もリンクで送れる（/?hs=popcorn）", pat(giftPop) === "popcorn" && giftPop.includes("届いた演出「ポップコーン」"), pat(giftPop));
const giftShishu = await (await fetch(BASE + "/?hs=shishu", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「ししゅう」もリンクで送れる（/?hs=shishu）", pat(giftShishu) === "shishu" && giftShishu.includes("届いた演出「ししゅう」"), pat(giftShishu));
const giftKami = await (await fetch(BASE + "/?hs=kamishibai", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「かみしばい」もリンクで送れる（/?hs=kamishibai）", pat(giftKami) === "kamishibai" && giftKami.includes("届いた演出「かみしばい」"), pat(giftKami));
const giftAburi = await (await fetch(BASE + "/?hs=aburidashi", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「あぶりだし」もリンクで送れる（/?hs=aburidashi）", pat(giftAburi) === "aburidashi" && giftAburi.includes("届いた演出「あぶりだし」"), pat(giftAburi));
const giftKalei = await (await fetch(BASE + "/?hs=mangekyo", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("おまけの演出「まんげきょう」もリンクで送れる（/?hs=mangekyo）", pat(giftKalei) === "mangekyo" && giftKalei.includes("届いた演出「まんげきょう」"), pat(giftKalei));
// v0.54.0：お正月モード（ユーザー「お正月モードとか新年とかの準備も始めようか」）。したく 12/27〜30 → 大みそか → お正月 1/1〜7 → 鏡びらき 1/11
check("じょやの かねの章（もちつきの下・がっしょうだんの上）と、ひみつ「かねつき名人」", order("hs-mo-h", "hs-jk-h", "hs-gs-h") && next.includes("かねつき名人"));
check("しろと はつもうでの章（まんげきょうの下・みくじメーカーの上）と、ひみつ「しろと おまいり」", order("hs-my-h", "hs-hm-h", "hs-mk-h") && next.includes("しろと おまいり"));
check("見つけるまで名前を出さないひみつ（百八つめの かね）", !next.includes("百八つめの かね"));
{
  const page = async (s, extra = "", path = "/") => (await fetch(BASE + path, { cache: "no-store", headers: { cookie: `dev-now=${at(s)}; hs-opened=1; ${extra}` } })).text();
  const [d26, d27, d31, ny0, ny7, ny8, k11, off, seen, first, gift, pv, bad, g26, g27, g3, g8, gOff, next28] = await Promise.all([
    page("2026-12-26T23:59:59+09:00"),
    page("2026-12-27T00:00:00+09:00"),
    page("2026-12-31T12:00:00+09:00"),
    page("2027-01-01T00:00:00+09:00", "hs-ny=2027"),
    page("2027-01-07T23:59:59+09:00", "hs-ny=2027"),
    page("2027-01-08T00:00:00+09:00"),
    page("2027-01-11T09:00:00+09:00"),
    page("2027-01-01T10:00:00+09:00", "hs-ny-off=1"),
    page("2027-01-02T10:00:00+09:00", "hs-ny=2027"),
    page("2027-01-01T10:00:00+09:00"),
    page("2027-01-01T10:00:00+09:00", "", "/?hs=dot"),
    page("2026-12-27T10:00:00+09:00", "", "/?oshogatsu=futsuka"),
    page("2026-12-10T10:00:00+09:00", "", "/?oshogatsu=nani"),
    page("2026-12-26T10:00:00+09:00", "", "/games"),
    page("2026-12-27T10:00:00+09:00", "", "/games"),
    page("2027-01-03T10:00:00+09:00", "", "/games"),
    page("2027-01-08T10:00:00+09:00", "", "/games"),
    page("2027-01-03T10:00:00+09:00", "hs-ny-off=1", "/games"),
    page("2028-01-01T10:00:00+09:00", "hs-ny=2028"),
  ]);
  const cover = (h) => h.includes('<span class="t1">あけまして</span><span class="t2">おめでとう！</span>');
  const usual = (h) => h.includes("ありがとう！") && !cover(h);
  const dana = (h) => (h.match(/class="nyx-dana is-([a-z]+)/) ?? [])[1] ?? "";
  const band = (h) => [...((h.match(/<section class="gm-mine gm-ny"[\s\S]*?<\/section>/) ?? [""])[0].matchAll(/href="\/#([a-z-]+)-h"/g))].map((m) => m[1]);
  check("お正月モード：12/26 までは、ふだんの ひみつのホーム", usual(d26) && !/class="[^"]*nyx-/.test(d26));
  check("お正月モード：12/27 の 0:00 から したく（表紙は ふだんの まま・かざりだな・あと 5 日）", usual(d27) && dana(d27) === "shitaku" && d27.includes('id="nyx-h"') && /あと\s*<b[^>]*>5<\/b>|あと 5/.test(d27.replaceAll("\u00a0", " ").replaceAll("<!-- -->", "")), dana(d27));
  check("お正月モード：12/31 は 大みそか（2026 年の ふりかえり）", usual(d31) && dana(d31) === "misoka" && d31.includes("大みそか") && d31.replaceAll("<!-- -->", "").includes("2026 年の"), dana(d31));
  check("お正月モード：1/1 の 0:00 から「あけまして おめでとう！」（枠も 紅白・ひつじ年）", cover(ny0) && dana(ny0) === "shogatsu" && ny0.includes("shell-pub mx-pub is-nyx") && ny0.includes("元日・ひつじ年"));
  check("お正月モード：1/7 の 23:59 まで", cover(ny7) && ny7.includes("七日・ひつじ年") && ny7.includes("is-nyx"));
  check("お正月モード：1/8 からは ふだんの 表紙", usual(ny8) && !/class="[^"]*nyx-/.test(ny8) && !ny8.includes("is-nyx"));
  check("お正月モード：1/11 は 鏡びらき（かざりだなは しまって ある）", usual(k11) && k11.includes("鏡びらき") && dana(k11) === "" && k11.includes("ところも あるよ"));
  check("お正月の かざりを しまった 人（hs-ny-off）には、ふだんの 表紙と［出す］だけ", usual(off) && dana(off) === "" && !off.includes("is-nyx") && off.includes("nyx-off") && !off.includes('class="hs-open"'));
  check("お正月に はじめて 開いた 人には、［もう見た］でも 新年の 演出（元日は ひので）。その 年に 1 回だけ", pat(first) === "hinode" && first.includes("新しい一年が奏でられる。") && !seen.includes('class="hs-open"'), pat(first));
  check("お正月でも、送られた 演出の リンク（/?hs=dot）が 先", pat(gift) === "dot" && gift.includes("届いた演出「ドット」"), pat(gift));
  check("お正月モードの 見本（/?oshogatsu=futsuka）は、12 月でも 二日の 表紙。知らない 名前なら 出さない", cover(pv) && pv.includes("二日・ひつじ年") && pv.includes('class="nyx-pv"') && usual(bad) && !bad.includes("nyx-pv"));
  check("ゲームの ページの「お正月の あそび」は 12/27〜1/7（きょうの ものが はじめ。しまった 人には 出さない）", !g26.includes("gm-ny") && band(g27)[0] === "hs-ok" && band(g27).length === 15 && band(g3)[0] === "hs-hn" && band(g3).length === 14 && !g8.includes("gm-ny") && !gOff.includes("gm-ny"), `${band(g27).length}・${band(g3).length}`);
  check("お正月モードは、つぎの 年も（2028 年は さる年）", cover(next28) && next28.includes("元日・さる年"));
}
// すごろくのマスの文：サイトに載っていることだけ（secret-sugoroku-data.ts）。出してはいけない言葉を確かめる
{
  const src = readFileSync(new URL("../src/app/(public)/_components/secret-sugoroku-data.ts", import.meta.url), "utf8");
  const body = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  check("すごろくに、射的・銃・票・状態の「まだ」を出さない", !/射的|鉄砲|銃|ピストル|票|まだ/.test(body));
}
// v0.32.1：演出をリンクで送る（/?hs=<演出>）・あの日から N 日
const giftHome = await (await fetch(BASE + "/?hs=dot", { cache: "no-store", headers: cookieAt("hs-opened=1; hs-last=dot") })).text();
check("送られたリンク（/?hs=dot）は、もう見ていても、その演出を出す", pat(giftHome) === "dot" && giftHome.includes("届いた演出「ドット」"), pat(giftHome));
const giftSecret = await (await fetch(BASE + "/?hs=arigato", { cache: "no-store", headers: cookieAt("hs-opened=1") })).text();
check("ひみつの 9 つ目（arigato）はリンクで送れない", !giftSecret.includes('class="hs-open"'));
check("演出のカードに［送る］（8 つ）", NAMES.every((x) => next.includes(`aria-label="「${x}」をリンクで送る"`)));
check("表紙に「あの日から 1 日」（11/29）", next.includes("あの日から 1 日"));
check("11/30 は「あの日から 2 日」、12/5 は「あの日から 1 週間」", (await get("/", at("2026-11-30T09:00:00+09:00"))).includes("あの日から 2 日") && later.includes("あの日から 1 週間"));

// パンフの QR の転送（GitHub Pages の docs/）は、メニューを消す形（?solo=1）を付けない
for (const dir of ["2f", "3f", "survey", "award"]) {
  const html = readFileSync(new URL(`../docs/${dir}/index.html`, import.meta.url), "utf8");
  check(`QR の転送 docs/${dir}/ は ?solo=1 を付けない`, !html.includes("solo"));
}

console.log(failed ? `\n${failed} 件 NG` : "\nすべて OK");
process.exit(failed ? 1 : 0);
