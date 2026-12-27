/*
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」）：ひみつ → その ひみつが ある 所（見出しの id）。
 * ひみつのノートの ヒントを 押したときに 行く 所（secret-notebook.tsx）と、ゲームの ページの トロフィー（games/games-list.tsx）に 使う。
 * きょうのおねがい（MISSION_DEFS）の kind と ひみつの id が 同じ ものは、その 行き先を そのまま 使う。ちがう ものだけ OWN に 書く
 */
import { SECRETS, type SecretId } from "./secret-found";
import { MISSION_DEFS } from "./secret-store";

/** null＝おねがいに 同じ 名前が あるけれど、べつの もの（copy の おねがいは「まねっこメロディ」、ひみつは「コピーしろ」） */
const OWN: Partial<Record<SecretId, string | null>> = {
  first: "#hs-th-h", full: "#hs-th-h", skip: "#hs-th-h", all8: "#hs-th-h", marathon: "#hs-th-h", sound: "#hs-th-h", jam: "#hs-th-h", extra: "#hs-th-h",
  dye: "#hs-band-h", notes8: "#hs-band-h", up: "#hs-band-h", down: "#hs-band-h", compose: "#hs-band-h", copy8: "#hs-band-h",
  paint: "#hs-paint-h", save: "#hs-paint-h", mikuji8: "#hs-mk-h", badge: "#hs-title", music: "#hs-mb-h", mysong: "#hs-mb-h",
  zukan: "#hs-cp-h", mission: "#hs-ms-h", card: "#hs-card-h", onair: "#hs-bc-h", frame: "#hs-fr-h", story9: "#hs-st-h",
  tcap: "#hs-tc-h", clover: "#hs-gd-h", menuwave: "#hs-menu-t", hyakuhachi: "#hs-jk-h", copy: null,
};

const WHERE = new Map<SecretId, string>();
for (const s of SECRETS) {
  const own = OWN[s.id];
  const href = own === undefined ? MISSION_DEFS.find((d) => d.kind === s.id)?.href : own;
  if (href) WHERE.set(s.id, href);
}

/** その ひみつが ある 所（きまった 所が ない ものは undefined） */
export const whereOf = (id: SecretId): string | undefined => WHERE.get(id);

/** その 遊び（メニューの href）の トロフィーに なる ひみつ。いくつも あるときは はじめの 1 つ（白紙の演出は「8 つの白紙」） */
export const trophyOf = (href: string): SecretId | undefined => (href === "#hs-th-h" ? "all8" : SECRETS.find((s) => WHERE.get(s.id) === href)?.id);
