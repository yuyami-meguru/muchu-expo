"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { send } from "../../_lib/client";
import { noteAuth } from "../_components/session-signal";
import { failMsg } from "../ops-result";

/**
 * アンケートの回答を 1 件だけ消す（v0.31.0。ためしに答えた分など）。集計の画面の自由記入の 1 つずつに出す。
 * 2026-11-29 ユーザー「これの回答だけ消せない？」（ご感想にあった、開催日より前のためしの回答。前は［回答を全部消す］しかなかった）
 * 消すのは回答まるごと（ほかの問いの答え・夢中アワードの投票も、数から抜ける）。控えはサーバーに残る（store.ts の removeSurvey）
 */
export function AnswerDelete({ id, when, lines }: { id: string; when: string; lines: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");

  async function remove() {
    const r = noteAuth(await send("/api/staff/survey", "DELETE", { id }));
    if (r.ok) {
      setMsg("");
      router.refresh();
    } else {
      setMsg(failMsg("回答を消すことが", r, "この画面を読み込み直して、回答が残っているか確かめてください"));
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" icon="消す" className="sr-del" aria-haspopup="dialog" aria-label={`この回答を消す（${when}）`} onClick={() => setOpen(true)}>
        消す
      </Button>
      <ConfirmDialog title="この回答を消しますか？" confirmLabel="この回答を消す" open={open} onOpenChange={setOpen} onConfirm={remove}>
        <p>{when} の回答です。ほかの問いの答えも、いっしょに消えます（回答の数・グラフ・表（CSV）から抜けます）。</p>
        {lines.length > 0 && (
          <ul className="sr-del-list">
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
        <p>まちがえて消したときは、サイトを作った人に言えば戻せます。</p>
      </ConfirmDialog>
      {msg && (
        <p className="sr-del-msg" role="alert">
          {msg}
        </p>
      )}
    </>
  );
}
