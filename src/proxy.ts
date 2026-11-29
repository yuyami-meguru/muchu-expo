import { NextResponse, type NextRequest } from "next/server";

/*
 * 館内の地図の QR から開いた人を、ホーム（ひみつのホーム）へ移す。
 * 2026-11-29 ユーザー「館内のフロアマップのQRは全部勝手にホームに飛ぶようにしよう！」。
 * - 実行委員の画面で刷る「各階の案内」の紙の QR は、サイトの /map?area=<階> を直接開く → ここで /?qr=<階> へ
 * - パンフ 3 ページ目（2 階・3 階）の QR は、GitHub Pages の転送（docs/2f・docs/3f）で直接 /?qr=f2・f3 へ
 * ホームでは ?qr= のとき、白紙から色が広がる演出を出す（_components/secret-opening.tsx）。
 *
 * サイトの中で階を切りかえたとき（画面の中の読みこみ）や、サイトの中のリンクから開いたときは、そのまま地図を出す。
 * 「QR から開いた」と見るのは、ページそのものの読みこみ（Sec-Fetch-Dest: document）で、
 * 外から始まったもの（Sec-Fetch-Site が none＝カメラ・アドレス欄・ブックマーク、または cross-site）だけ。
 * この見分けの印を送らない古い端末や、確かめるスクリプト（fetch）は、今までどおり地図を開く。
 * 外（OUTSIDE＝"outside"）の地図と、場所を指した地図（?place=）は移さない。
 */
export function proxy(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const area = searchParams.get("area");
  if (!area || area === "outside" || searchParams.has("place")) return NextResponse.next();

  const h = req.headers;
  // ページそのものの読みこみだけ。画面の中の読みこみ（階の切りかえ・先読み）は fetch なので Sec-Fetch-Dest が empty → そのまま
  // （Next は RSC の印（rsc ヘッダー・?_rsc）を proxy に渡さないので、それでは見分けない）
  if (h.get("sec-fetch-dest") !== "document") return NextResponse.next();
  const site = h.get("sec-fetch-site");
  if (site !== "none" && site !== "cross-site") return NextResponse.next();
  // このサイトのページから来たとき（Referer がこのサイト）もそのまま
  const ref = h.get("referer");
  if (ref) {
    try {
      if (new URL(ref).host === req.nextUrl.host) return NextResponse.next();
    } catch {
      // 読めない Referer は外から来たものとして扱う
    }
  }

  const to = new URL("/", req.url);
  to.searchParams.set("qr", area);
  return NextResponse.redirect(to, 307);
}

export const config = { matcher: "/map" };
