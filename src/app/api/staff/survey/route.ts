import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { fail, guarded, needAdmin, ok, readBody, sameOrigin } from "@/lib/api";
import { clearSurvey, getSetting, listSurvey, loadAll, removeSurvey, setSurveyOpen } from "@/lib/store";
import { AWARD_KEY, parseAward } from "@/app/(public)/award/award-data";
import { toCsv, type SurveyAnswer } from "@/lib/survey";

/* アンケートの集計の窓口（実行委員・先生だけ） */

/** 実行委員だけ（ログインしていない・切れた → 401、お店の人 → 403） */
function adminOr403() {
  return needAdmin();
}

/** 回答を表（CSV）で書き出す */
export async function GET() {
  return guarded(async () => {
    const no = await adminOr403();
    if (no) return no;
    const [{ shops }, awardRaw] = await Promise.all([loadAll(), getSetting(AWARD_KEY)]);
    const names = Object.fromEntries(shops.map((s) => [s.id, s.name]));
    const awardNames = Object.fromEntries(parseAward(awardRaw).awards.map((x) => [x.id, x.name]));
    const answers = (await listSurvey()) as SurveyAnswer[];
    const jst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, "");
    return new NextResponse(toCsv(answers.slice().reverse(), names, awardNames), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="muchu-survey-${jst}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  });
}

/** 受付のオン・オフ */
export async function PUT(req: NextRequest) {
  return guarded(async () => {
    const no = await adminOr403();
    if (no) return no;
    const b = await readBody(req, z.object({ open: z.boolean() }));
    if ("error" in b) return b.error;
    await setSurveyOpen(b.data.open);
    return ok({ open: b.data.open });
  });
}

/**
 * 回答を消す。
 * - {id}：その 1 件だけ（v0.31.0。ためしに答えた分など。回答まるごと。控えはサーバーに残る）。id は集計の画面の印（store.ts の surveyId）
 * - {confirm:"消す"}：全部（ためしに答えた分を、当日の前に消す）
 * どちらも、ほかの欄が混ざっていたら断る（「全部消す」の言葉と印をいっしょに送っても、全部は消さない）
 */
const deleteBody = z.union([z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{16}$/) }).strict(), z.object({ confirm: z.literal("消す") }).strict()]);

export async function DELETE(req: NextRequest) {
  return guarded(async () => {
    if (!sameOrigin(req)) return fail(403, "このサイトの画面から操作してください");
    const no = await adminOr403();
    if (no) return no;
    const b = await readBody(req, deleteBody);
    if ("error" in b) return fail(400, "確認の言葉がちがいます");
    if ("id" in b.data) {
      if (!(await removeSurvey(b.data.id))) return fail(404, "その回答は見つかりませんでした（もう消えているかもしれません）。この画面を読み込み直してください");
      return ok({ removed: 1 });
    }
    await clearSurvey();
    return ok();
  });
}
