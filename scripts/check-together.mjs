// みんなの数（ひみつのホームで、みんなが見た演出・落としたしずく・鳴らしたバンダナ・引いたみくじの合計）の窓口を確かめる。
// 2026-11-30 ユーザー「3 周目も足す」で足した（v0.33.0）。手元の next dev に向けて実行する：
//   npm run dev のあとで  node scripts/check-together.mjs
// 時刻は手元だけのクッキー dev-now（ミリ秒の数）で変える（本番では読まないので、本番には向けない）。
// 試しに足した数は手元の .data/dev.json（hashes の "secret-count"）に残る（1 回の実行で 演出 2・しずく 3・バンダナ 3・みくじ 1）。
// 回数の上限（429）は確かめない（このサーバーの中の数がたまって、しばらく画面から数えられなくなるため）
import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3470";
const PATH = "/api/secret/count";
const KEYS = ["plays", "drops", "notes", "mikuji"];
const at = (s) => Date.parse(s);
const AFTER = at("2026-11-29T10:00:00+09:00");
const BEFORE = at("2026-11-28T15:00:00+09:00");

let failed = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "OK " : "NG "} ${name}${extra ? `  (${extra})` : ""}`);
  if (!cond) failed++;
}

/** 窓口へ送る。body が文字ならそのまま、ほかは JSON にする。now を渡すとクッキー dev-now を付ける */
async function call(method, { body, now, headers = {}, path = PATH } = {}) {
  const r = await fetch(BASE + path, {
    method,
    redirect: "manual",
    cache: "no-store",
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(now !== undefined ? { cookie: `dev-now=${now}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, text, headers: r.headers };
}
const read = async () => (await call("GET")).json ?? {};
const post = (d, now = AFTER, headers = {}) => call("POST", { body: { d }, now, headers });
const diff = (a, b) => Object.fromEntries(KEYS.map((k) => [k, (b[k] ?? 0) - (a[k] ?? 0)]));
const same = (a, b) => KEYS.every((k) => (a[k] ?? 0) === (b[k] ?? 0));
const show = (x) => KEYS.map((k) => `${k} ${x[k] ?? 0}`).join("・");

// ───── 読む（GET） ─────
const g = await call("GET");
check("GET は 200", g.status === 200, `${g.status}`);
check(
  "GET は 4 つの数（0 以上の整数）だけを返す",
  !!g.json && KEYS.every((k) => Number.isInteger(g.json[k]) && g.json[k] >= 0) && Object.keys(g.json).every((k) => KEYS.includes(k)),
  g.text.slice(0, 120),
);
const cc = g.headers.get("cache-control") ?? "";
check("GET は CDN に 30 秒置ける（s-maxage=30・stale-while-revalidate=60）", /public/.test(cc) && /s-maxage=30\b/.test(cc) && /stale-while-revalidate=60\b/.test(cc), cc);
const q = await call("GET", { path: `${PATH}?x=1` });
check("? を付けた GET は、? の無いアドレスへ回す（308。CDN を外して Redis を呼ばせない）", q.status === 308 && new URL(q.headers.get("location") ?? "/", BASE).pathname === PATH && !(q.headers.get("location") ?? "").includes("?"), `${q.status} ${q.headers.get("location")}`);

// ───── 足す（POST。11/29 の 0:00 から） ─────
// 画面で遊んでいる人（ほかのタブ）の分がちょうど混ざったときのために、合わなければ 1 回だけやり直す
const delta = { plays: 1, drops: 3, notes: 2, mikuji: 1 };
let okPost = null;
let d1 = null;
for (let i = 0; i < 2; i++) {
  const before = await read();
  okPost = await post(delta);
  const after = await read();
  d1 = diff(before, after);
  if (same(d1, delta)) break;
}
check("11/29 からは、足せる（200・ok）", okPost?.status === 200 && okPost.json?.ok === true, `${okPost?.status} ${okPost?.text.slice(0, 80)}`);
check("足した数だけ、合計がふえる", same(d1, delta), show(d1));

const b2 = await read();
const own = await post({ notes: 1 }, AFTER, { origin: BASE });
check("同じサイトの Origin からも足せる（200）", own.status === 200, `${own.status}`);
check("1 つの欄だけでも足せる（ほかの欄は変わらない）", same(diff(b2, await read()), { plays: 0, drops: 0, notes: 1, mikuji: 0 }));

const b3 = await read();
const plain = await call("POST", { body: { d: { plays: 1 } } });
check("クッキー dev-now が無ければ、いまの時刻（11/29 より後）で足せる", plain.status === 200, `${plain.status}`);
check("…そして 1 ふえる", same(diff(b3, await read()), { plays: 1, drops: 0, notes: 0, mikuji: 0 }));

// ───── 断る ─────
const base = await read();
const early = await post({ plays: 1 }, BEFORE);
check("11/28（ひみつのホームより前）は 409", early.status === 409 && /11\/29/.test(early.json?.error ?? ""), `${early.status} ${early.json?.error ?? ""}`);
const early2 = await post({ plays: 1 }, at("2026-11-28T23:59:59+09:00"));
check("11/28 の 23:59:59 も 409", early2.status === 409, `${early2.status}`);

const bad = [
  ["マイナスの数", { d: { plays: -1 } }],
  ["演出が 21（上限 20）", { d: { plays: 21 } }],
  ["しずくが 301（上限 300）", { d: { drops: 301 } }],
  ["バンダナが 301（上限 300）", { d: { notes: 301 } }],
  ["みくじが 21（上限 20）", { d: { mikuji: 21 } }],
  ["整数でない数", { d: { drops: 1.5 } }],
  ["数でなく文字", { d: { plays: "1" } }],
  ["知らない欄（d の中）", { d: { plays: 1, toys: 1 } }],
  ["知らない欄（外。端末の印などは受け取らない）", { d: { plays: 1 }, device: "abcdefgh12" }],
  ["空（d が {}）", { d: {} }],
  ["どれも 0", { d: { plays: 0, drops: 0, notes: 0, mikuji: 0 } }],
  ["d が無い", {}],
  ["d が配列", { d: [1] }],
  ["JSON でない", "plays=1"],
];
for (const [name, body] of bad) {
  const r = await call("POST", { body, now: AFTER });
  check(`形がちがう：${name} → 400`, r.status === 400, `${r.status}`);
}
const noJson = await fetch(BASE + PATH, { method: "POST", headers: { "content-type": "text/plain", cookie: `dev-now=${AFTER}` }, body: JSON.stringify({ d: { plays: 1 } }) });
check("JSON でない送り方（text/plain）→ 415", noJson.status === 415, `${noJson.status}`);
const foreign = await post({ plays: 1 }, AFTER, { origin: "https://evil.example" });
check("ほかのサイトの Origin → 403", foreign.status === 403, `${foreign.status}`);
check("断ったときは、合計が変わらない", same(base, await read()), show(diff(base, await read())));

// ───── 手元の保存（.data/dev.json）にも残っている ─────
let file = null;
try {
  file = JSON.parse(readFileSync(new URL("../.data/dev.json", import.meta.url), "utf8")).hashes?.["secret-count"] ?? null;
} catch {}
if (file) {
  const now = await read();
  check("手元の保存（.data/dev.json の hashes.secret-count）と、GET の合計が同じ", KEYS.every((k) => Number(file[k] ?? 0) === now[k]), `${JSON.stringify(file)}`);
} else console.log("--  手元の保存（.data/dev.json）が無いので、保存の中身は確かめない（Upstash につないだ手元など）");

// ───── ひみつのホームの画面 ─────
const home = await (await fetch(BASE + "/", { cache: "no-store", headers: { cookie: `dev-now=${AFTER}; hs-opened=1` } })).text();
check("ひみつのホームに「みんなの数」の欄がある", home.includes('class="hm-sec hs-tg"') && home.includes("みんなの数") && home.includes("だれがしたかは"));
check("「みんなの数」に 4 つの札（見た演出・落としたしずく・鳴らしたバンダナ・引いたみくじ）", ["見た演出", "落としたしずく", "鳴らしたバンダナ", "引いたみくじ"].every((x) => home.includes(`class="hs-tg-label">${x}<`)));
check("はじめは数を読みこまない（「…」で待つ。見えそうになったら読む）", (home.match(/class="hs-tg-n is-wait"/g) ?? []).length === 4);
const dayHome = await (await fetch(BASE + "/", { cache: "no-store", headers: { cookie: `dev-now=${BEFORE}` } })).text();
check("当日（11/28）のふだんのホームには「みんなの数」が無い", !dayHome.includes("hs-tg"));
check("状態の言葉に「まだ」を使わない（みんなの数）", !/まだ/.test(home.slice(home.indexOf('class="hm-sec hs-tg"'), home.indexOf('class="hm-sec hs-tg"') + 4000)));

console.log(failed ? `\n${failed} 件 NG` : "\nすべて OK");
process.exit(failed ? 1 : 0);
