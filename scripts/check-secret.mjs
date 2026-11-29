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
check("あの日のきろくと、当日のページへの入口がある", next.includes("あの日のきろく") && next.includes('href="/shops"') && next.includes('href="/map"'));
const data = JSON.parse(readFileSync(new URL("../.data/dev.json", import.meta.url), "utf8"));
// 手元のデータ（.data/dev.json）のお店は「id → 中身（JSON の文字か、そのままの形）」
const shops = Object.values(data.shop ?? {})
  .map((v) => (typeof v === "string" ? JSON.parse(v) : v))
  .filter((s) => !s.hidden);
check("きろくのお店・出し物の数が、表に出しているお店の数", shops.length > 0 && next.includes(`<b>${shops.length}</b>`), `${shops.length} 件`);

// その先の日は「11 月 28 日は」
const later = await get("/", at("2026-12-05T10:00:00+09:00"));
check("11/30 から先は「11 月 28 日は」", later.includes("ひみつのホーム") && later.includes("11 月 28 日は") && !later.includes("きのうは"));

// ほかのページは、次の日もそのまま
check("次の日も、お店・出し物のページが開く", (await get("/shops", at("2026-11-29T09:00:00+09:00"))).includes("お店・出し物"));
check("次の日も、マップが開く", (await get("/map?area=f2", at("2026-11-29T09:00:00+09:00"))).includes("知育館 2階"));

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

// パンフの QR の転送（GitHub Pages の docs/）は、メニューを消す形（?solo=1）を付けない
for (const dir of ["2f", "3f", "survey", "award"]) {
  const html = readFileSync(new URL(`../docs/${dir}/index.html`, import.meta.url), "utf8");
  check(`QR の転送 docs/${dir}/ は ?solo=1 を付けない`, !html.includes("solo"));
}

console.log(failed ? `\n${failed} 件 NG` : "\nすべて OK");
process.exit(failed ? 1 : 0);
