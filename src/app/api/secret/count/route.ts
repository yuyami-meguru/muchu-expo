import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, fail, guarded, ok, readBody } from "@/lib/api";
import { SECRET_FROM } from "@/lib/ops";
import { addSecretCounts, allowHere, readSecretCounts } from "@/lib/store";

/*
 * みんなの数の窓口（2026-11-30 ユーザー「3 周目も足す」）。ひみつのホームで、みんなが見た演出・落としたしずく・
 * 鳴らしたバンダナ・引いたみくじの合計を、読む・足す。画面は (public)/_components/secret-together.tsx。
 *  GET  …… 合計 { plays, drops, notes, mikuji }。Vercel の CDN に 30 秒置き、そのあと 60 秒は古いのを出しながら読み直す
 *          → 何人が開いても、Redis を読むのは 30 秒に 1 回ほど（1 回の読みは HGETALL 1 回）
 *  POST …… { d: { plays?, drops?, notes?, mikuji? } } を足す。ログインはいらない。だれがしたか・端末の印は受け取らない（数だけ）。
 *          - ひみつのホームが出る 11/29 の 0:00（SECRET_FROM）より前は 409
 *          - 1 回で足せる数にも上限（演出 20・しずく 300・バンダナ 300・みくじ 20。画面は 20 秒に 1 回までしか送らない）
 *          - 回数の上限は、つなぎ先（IP）ごとに 10 分 40 回（画面は 20 秒に 1 回なので、ふつうに遊ぶ人は 30 回ほど）。
 *            このサーバー全体でも 10 分 400 回まで（いたずらで Upstash の無料の回数を使い切らないように）。どちらもこのサーバーの中だけで数える（Upstash を使わない）
 *          - Upstash は、足す欄の数だけ（1〜4 回）を 1 回の通信で（store.ts の addSecretCounts）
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
      .object({ plays: upTo(20), drops: upTo(300), notes: upTo(300), mikuji: upTo(20) })
      .strict()
      .refine((d) => Object.values(d).some((v) => typeof v === "number" && v > 0), "足す数がありません"),
  })
  .strict();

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
    const counts = await readSecretCounts();
    return NextResponse.json(counts, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
  });
}

export async function POST(req: NextRequest) {
  return guarded(async () => {
    // ほかのサイトから（Origin がちがう）は 403、JSON でなければ 415、形がちがえば 400（api.ts の readBody）
    const b = await readBody(req, countBody, { invalid: "送られた数の形がちがいます" });
    if ("error" in b) return b.error;
    if (nowOf(req) < SECRET_FROM) return fail(409, "みんなの数は、11/29（日）から数えます");
    if (!allowHere(`secret-count:${clientIp(req)}`, LIMIT, WINDOW_SEC) || !allowHere("secret-count:all", LIMIT_ALL, WINDOW_SEC)) {
      return fail(429, "いまは数を受け付けられません。少し待ってから、もう一度ためしてください");
    }
    await addSecretCounts(b.data.d);
    return ok();
  });
}
