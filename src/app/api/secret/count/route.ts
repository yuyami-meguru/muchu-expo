import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, fail, guarded, ok, readBody } from "@/lib/api";
import { SECRET_FROM } from "@/lib/ops";
import { addSecretCounts, allowHere, readSecretCounts, SECRET_COUNT_KEYS, type SecretCounts } from "@/lib/store";

/*
 * みんなの数の窓口（2026-11-30 ユーザー「3 周目も足す」）。ひみつのホームで、みんなが見た演出・落としたしずく・
 * 鳴らしたバンダナ・引いたみくじの合計を、読む・足す。画面は (public)/_components/secret-together.tsx。
 *  GET  …… 合計 { plays, drops, notes, mikuji }。Vercel の CDN に 30 秒置き、そのあと 60 秒は古いのを出しながら読み直す
 *          → 何人が開いても、Redis を読むのは 30 秒に 1 回ほど（1 回の読みは HGETALL 1 回）
 *  POST …… { d: { plays?, drops?, notes?, mikuji? } } を足す。ログインはいらない。だれがしたか・端末の印は受け取らない（数だけ）。
 *          - ひみつのホームが出る 11/29 の 0:00（SECRET_FROM）より前は 409
 *          - 1 回で足せる数にも上限（演出 20・しずく 300・バンダナ 300・みくじ 20。画面は 20 秒に 1 回までしか送らない）
 *          - 回数の上限は、つなぎ先（IP。IPv6 は前半の 64 ビット）ごとに 10 分 40 回（画面は 20 秒に 1 回なので、ふつうに遊ぶ人は 30 回ほど）。
 *            このサーバー全体でも 10 分 400 回まで。どちらもこのサーバーの中だけで数える（Upstash を使わない）
 *          - v0.35.0（見直し）：受け付けた数は、このサーバーの中に 20 秒ためてから、まとめて 1 回だけ Redis に書く（after）。
 *            サーバーが増えても、いたずらで回数が増えても、Upstash の命令は 20 秒に 1 回（足す欄の数だけ）まで。1 回で足せる数にも上限（FLUSH_CAP）
 *  GET も、このサーバーの中で 20 秒は読んだ数を使い回す（CDN に当たらなかったときも Redis へ行かない）。まだ書いていない分も足して返す
 */
export const dynamic = "force-dynamic";

const PATH = "/api/secret/count";
const LIMIT = 40;
const LIMIT_ALL = 400;
const WINDOW_SEC = 600;

const upTo = (max: number) => z.number().int().min(0).max(max).optional();
const countBody = z
  .object({
    d: z
      .object({ plays: upTo(10), drops: upTo(300), notes: upTo(300), mikuji: upTo(10) })
      .strict()
      .refine((d) => Object.values(d).some((v) => typeof v === "number" && v > 0), "足す数がありません"),
  })
  .strict();

/* ───── このサーバーの中にためる（v0.35.0） ───── */
const FLUSH_MS = process.env.NODE_ENV === "production" ? 20_000 : 0; // 手元はすぐ書く（確かめやすいように）
const CACHE_MS = 20_000;
// 1 回の書きこみで足せる上限（いたずらで数が 9 けた・10 けたにならないように。ふつうはずっと少ない）
const FLUSH_CAP: SecretCounts = { plays: 2000, drops: 20000, notes: 20000, mikuji: 2000 };
const pending: SecretCounts = { plays: 0, drops: 0, notes: 0, mikuji: 0 };
let scheduled = false;
let cache: { at: number; v: SecretCounts } | null = null;

function addPending(d: Partial<SecretCounts>) {
  for (const k of SECRET_COUNT_KEYS) pending[k] = Math.min(FLUSH_CAP[k], pending[k] + (d[k] ?? 0));
}
const withPending = (v: SecretCounts): SecretCounts => ({ plays: v.plays + pending.plays, drops: v.drops + pending.drops, notes: v.notes + pending.notes, mikuji: v.mikuji + pending.mikuji });

/** ためた分を Redis に書く（書けなかったら、ためた所に戻す） */
async function flush() {
  const d: SecretCounts = { ...pending };
  for (const k of SECRET_COUNT_KEYS) pending[k] = 0;
  if (!SECRET_COUNT_KEYS.some((k) => d[k] > 0)) return;
  try {
    await addSecretCounts(d);
    if (cache) for (const k of SECRET_COUNT_KEYS) cache.v[k] += d[k];
  } catch (e) {
    addPending(d);
    console.error("みんなの数を書けませんでした", e);
  }
}

/** IPv6 は前半の 64 ビットでまとめる（1 人がアドレスを変えて、上限をすり抜けないように） */
const ipKey = (ip: string) => (ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip);

/** いまの時刻。手元（next dev）だけ、クッキー dev-now（日時の文字か、ミリ秒の数）で変えられる（page.tsx の homeNow と同じ。本番では読まない） */
function nowOf(req: NextRequest) {
  if (process.env.NODE_ENV !== "production") {
    const v = req.cookies.get("dev-now")?.value ?? "";
    const t = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return Date.now();
}

export async function GET(req: NextRequest) {
  // ? を付けると CDN の置き場を外れて、毎回ここまで来てしまう（いたずらで Upstash の枠を使い切られる。/api/status と同じ）。
  // 画面は ? を付けないので、Redis には通さず ? の無いアドレスへ回す
  if (req.nextUrl.search) {
    return NextResponse.redirect(new URL(PATH, req.nextUrl.origin), { status: 308, headers: { "Cache-Control": "public, max-age=3600" } });
  }
  return guarded(async () => {
    if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), v: await readSecretCounts() };
    return NextResponse.json(withPending(cache.v), { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
  });
}

export async function POST(req: NextRequest) {
  return guarded(async () => {
    // ほかのサイトから（Origin がちがう）は 403、JSON でなければ 415、形がちがえば 400（api.ts の readBody）
    const b = await readBody(req, countBody, { invalid: "送られた数の形がちがいます" });
    if ("error" in b) return b.error;
    if (nowOf(req) < SECRET_FROM) return fail(409, "みんなの数は、11/29（日）から数えます");
    if (!allowHere(`secret-count:${ipKey(clientIp(req))}`, LIMIT, WINDOW_SEC) || !allowHere("secret-count:all", LIMIT_ALL, WINDOW_SEC)) {
      return fail(429, "いまは数を受け付けられません。少し待ってから、もう一度ためしてください");
    }
    addPending(b.data.d);
    if (FLUSH_MS === 0) await flush();
    else if (!scheduled) {
      // 20 秒後に、それまでにたまった分をまとめて書く（返事は先に返す）
      scheduled = true;
      after(async () => {
        await new Promise((ok) => setTimeout(ok, FLUSH_MS));
        scheduled = false;
        await flush();
      });
    }
    return ok();
  });
}
