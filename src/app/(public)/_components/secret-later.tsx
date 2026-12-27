"use client";

/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：下のほうの章を、あとから組み立てる（部品。段取りは secret-later-core.ts）。
 * - <Later id="hs-rh" />：はじめは見出しと説明だけの仮の章（サーバーの HTML もこれだけ）。近づいたら・手が空いたら、章のプログラムを読みこんで入れかえる
 * - <LaterBoss />：段取り（どの章から組み立てるか）。ひみつのホームの いちばん下に 1 つ
 * 仮の章の見出し・説明は secret-later-data.ts（章の中身と同じ字）。高さは secret-later.css（入れかわったときに、下の章がなるべく動かないように）。
 * 章を足すとき：LOADERS・secret-later-data.ts・secret-later.css（地の色と高さ）の 3 か所
 */
import { Fragment, startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { built, leaving, refocus, register, startLater, swapped } from "./secret-later-core";
import { LATER, type LaterId } from "./secret-later-data";
import "../secret-later.css";

const LOADERS: Record<LaterId, () => Promise<ComponentType>> = {
  "hs-kc": () => import("./secret-closet").then((m) => m.SecretCloset),
  "hs-ro": () => import("./secret-room").then((m) => m.SecretRoom),
  "hs-ok": () => import("./secret-osouji").then((m) => m.SecretOsouji),
  "hs-od": () => import("./secret-odekake").then((m) => m.SecretOdekake),
  "hs-un": () => import("./secret-unten").then((m) => m.SecretUnten),
  "hs-cr": () => import("./secret-crepe").then((m) => m.SecretCrepe),
  "hs-yd": () => import("./secret-yukidaruma").then((m) => m.SecretYukidaruma),
  "hs-sk": () => import("./secret-skate").then((m) => m.SecretSkate),
  "hs-pr": () => import("./secret-present").then((m) => m.SecretPresent),
  "hs-fs": () => import("./secret-tsuri").then((m) => m.SecretTsuri),
  "hs-st": () => import("./secret-story").then((m) => m.SecretStory),
  "hs-mb": () => import("./secret-musicbox").then((m) => m.SecretMusicBox),
  "hs-rh": () => import("./secret-rhythm").then((m) => m.SecretRhythm),
  "hs-oa": () => import("./secret-oto").then((m) => m.SecretOto),
  "hs-mn": () => import("./secret-manekko").then((m) => m.SecretManekko),
  "hs-mo": () => import("./secret-mochi").then((m) => m.SecretMochi),
  "hs-jk": () => import("./secret-joya").then((m) => m.SecretJoya),
  "hs-gs": () => import("./secret-gassho").then((m) => m.SecretGassho),
  "hs-kb": () => import("./secret-koppu").then((m) => m.SecretKoppu),
  "hs-jp": () => import("./secret-jump").then((m) => m.SecretJump),
  "hs-mg": () => import("./secret-micro").then((m) => m.SecretMicro),
  "hs-sm": () => import("./secret-sumo").then((m) => m.SecretSumo),
  "hs-hy": () => import("./secret-hockey").then((m) => m.SecretHockey),
  "hs-oh": () => import("./secret-ohajiki").then((m) => m.SecretOhajiki),
  "hs-dr": () => import("./secret-daruma").then((m) => m.SecretDaruma),
  "hs-do": () => import("./secret-otoshi").then((m) => m.SecretOtoshi),
  "hs-ah": () => import("./secret-hoi").then((m) => m.SecretHoi),
  "hs-kd": () => import("./secret-kendama").then((m) => m.SecretKendama),
  "hs-mr": () => import("./secret-mogura").then((m) => m.SecretMogura),
  "hs-hn": () => import("./secret-hane").then((m) => m.SecretHane),
  "hs-pg": () => import("./secret-golf").then((m) => m.SecretGolf),
  "hs-tw": () => import("./secret-tower").then((m) => m.SecretTower),
  "hs-pb": () => import("./secret-pinball").then((m) => m.SecretPinball),
  "hs-hk": () => import("./secret-hikouki").then((m) => m.SecretHikouki),
  "hs-tb": () => import("./secret-taketombo").then((m) => m.SecretTaketombo),
  "hs-tk": () => import("./secret-tako").then((m) => m.SecretTako),
  "hs-paint": () => import("./secret-paint").then((m) => m.SecretPaint),
  "hs-fr": () => import("./secret-frame").then((m) => m.SecretFrame),
  "hs-ng": () => import("./secret-nenga").then((m) => m.SecretNenga),
  "hs-kg": () => import("./secret-kakizome").then((m) => m.SecretKakizome),
  "hs-hc": () => import("./secret-hanko").then((m) => m.SecretHanko),
  "hs-fk": () => import("./secret-fuku").then((m) => m.SecretFuku),
  "hs-kr": () => import("./secret-kirie").then((m) => m.SecretKirie),
  "hs-og": () => import("./secret-origami").then((m) => m.SecretOrigami),
  "hs-pp": () => import("./secret-parapara").then((m) => m.SecretParapara),
  "hs-gm": () => import("./secret-koma").then((m) => m.SecretKoma),
  "hs-my": () => import("./secret-mangekyo").then((m) => m.SecretMangekyo),
  "hs-hm": () => import("./secret-hatsumode").then((m) => m.SecretHatsumode),
  "hs-mk": () => import("./secret-mikuji").then((m) => m.SecretMikuji),
  "hs-cp": () => import("./secret-capsule").then((m) => m.SecretCapsule),
  "hs-mt": () => import("./secret-match").then((m) => m.SecretMatch),
  "hs-ks": () => import("./secret-kasane").then((m) => m.SecretKasane),
  "hs-dg": () => import("./secret-dango").then((m) => m.SecretDango),
  "hs-mc": () => import("./secret-machigai").then((m) => m.SecretMachigai),
  "hs-dk": () => import("./secret-dokoka").then((m) => m.SecretDokoka),
  "hs-lg": () => import("./secret-logic").then((m) => m.SecretLogic),
  "hs-tn": () => import("./secret-tangram").then((m) => m.SecretTangram),
  "hs-ke": () => import("./secret-kagee").then((m) => m.SecretKagee),
  "hs-mz": () => import("./secret-meiro").then((m) => m.SecretMeiro),
  "hs-nk": () => import("./secret-neko").then((m) => m.SecretNeko),
  "hs-hf": () => import("./secret-hitofude").then((m) => m.SecretHitofude),
  "hs-sn": () => import("./secret-senro").then((m) => m.SecretSenro),
  "hs-ko": () => import("./secret-korokoro").then((m) => m.SecretKorokoro),
  "hs-os": () => import("./secret-osechi").then((m) => m.SecretOsechi),
  "hs-qz": () => import("./secret-quiz").then((m) => m.SecretQuiz),
  "hs-sg": () => import("./secret-sugoroku").then((m) => m.SecretSugoroku),
  "hs-rv": () => import("./secret-reversi").then((m) => m.SecretReversi),
  "hs-nz": () => import("./secret-nazo").then((m) => m.SecretNazo),
  "hs-tj": () => import("./secret-tejina").then((m) => m.SecretTejina),
  "hs-sr": () => import("./secret-shiritori").then((m) => m.SecretShiritori),
  "hs-kt": () => import("./secret-karuta").then((m) => m.SecretKaruta),
  "hs-bc": () => import("./secret-radio").then((m) => m.SecretRadio),
  "hs-tc": () => import("./secret-tcap").then((m) => m.SecretTimeCapsule),
  "hs-gd": () => import("./secret-garden").then((m) => m.SecretGarden),
};

/** 読みこんだ章（同じ読みこみのあいだ、ほかのページから戻ったときは、はじめから組み立てる＝サーバーではいつも空） */
const parts = new Map<LaterId, ComponentType>();
const loads = new Map<LaterId, Promise<void>>();
function load(id: LaterId): Promise<void> {
  let p = loads.get(id);
  if (!p) {
    p = LOADERS[id]().then((C) => {
      parts.set(id, C);
    });
    p.catch(() => loads.delete(id));
    loads.set(id, p);
  }
  return p;
}

export function Later({ id }: { id: LaterId }) {
  const [C, setC] = useState<ComponentType | null>(() => parts.get(id) ?? null);
  const [bad, setBad] = useState(false);
  /** 仮の章の見出しを選んでいたか */
  const focused = useRef(false);

  const put = useCallback(
    (urgent: boolean) => {
      const P = parts.get(id);
      if (!P) return;
      const go = () => {
        setBad(false);
        setC(() => P);
      };
      // 急がないときは、こまぎれに描く（動かしている手を止めないように）
      if (urgent) go();
      else startTransition(go);
    },
    [id],
  );
  const fail = useCallback(() => setBad(true), []);
  const gone = useCallback((f: boolean) => {
    focused.current = f;
  }, []);

  useLayoutEffect(() => {
    if (!C) return;
    swapped(id);
    if (!focused.current) return;
    focused.current = false;
    refocus(id);
  }, [C, id]);
  useEffect(() => {
    if (C) built(id);
  }, [C, id]);

  if (C) return <C />;
  return <Shell id={id} bad={bad} put={put} fail={fail} gone={gone} />;
}

/** 電波が切れているか */
function subscribeOnline(f: () => void) {
  window.addEventListener("online", f);
  window.addEventListener("offline", f);
  return () => {
    window.removeEventListener("online", f);
    window.removeEventListener("offline", f);
  };
}
const isOffline = () => navigator.onLine === false;

/** 仮の章（見出しと説明だけ） */
function Shell({ id, bad, put, fail, gone }: { id: LaterId; bad: boolean; put: (urgent: boolean) => void; fail: () => void; gone: (focused: boolean) => void }) {
  const ref = useRef<HTMLElement>(null);

  // 消える直前（画面から外れる前）に、中を選んでいたかを覚える
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return () => gone(el.contains(document.activeElement));
  }, [gone]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return register({ id, el, load: () => load(id), put, fail });
  }, [id, put, fail]);

  const offline = useSyncExternalStore(subscribeOnline, isOffline, () => false);
  const d = LATER[id];
  return (
    <section ref={ref} className={`hm-sec hs-lz ${id}`} data-lz={id} aria-labelledby={`${id}-h`}>
      <div className="hm-wrap">
        <h2 id={`${id}-h`} className="hm-h2 px-title">
          {d.t.map((x, i) => (
            <Fragment key={x}>
              {i > 0 && <wbr />}
              {x}
            </Fragment>
          ))}
        </h2>
        <p className="hm-lead">
          {d.lead.map((x) => (
            <Fragment key={x}>
              {x.startsWith(" ") && " "}
              <span className="keep">{x.trimStart()}</span>
            </Fragment>
          ))}
        </p>
        {bad ? (
          <p className="hs-lz-bad">
            <span className="keep">うまく よみこめませんでした。</span>
            <button type="button" className="hm-btn" onClick={() => window.location.reload()}>
              ページを よみこみ直す
            </button>
          </p>
        ) : (
          <p className="hs-lz-wait">{offline ? "でんぱが もどるのを、まっています…" : "よういしています…"}</p>
        )}
      </div>
    </section>
  );
}

/** 遠くにあっても、手が空いたときに組み立てる章：しろが おでかけ中（帰ってきた知らせを出すため）。記録は secret-odekake.tsx の muchu-odekake */
function wants(): LaterId[] {
  try {
    const v = JSON.parse(window.localStorage.getItem("muchu-odekake") ?? "null") as { trip?: unknown } | null;
    return v && typeof v === "object" && v.trip ? ["hs-od"] : [];
  } catch {
    return [];
  }
}

/** 段取り（画面には何も出さない） */
export function LaterBoss() {
  useEffect(() => startLater(wants()), []);
  return null;
}

/**
 * v0.52.0：画面の中で ほかの ページ（下の タブの「ゲーム」など）へ 移る とき、見ていた所を 残す（「戻る」で もどったとき 用。secret-later-core.ts の leaving）。
 * 章より 前に 置く（ページを 片づける ときは 前から 順に 外すので、章が 画面から 外れる 前に 呼ばれる。LaterBoss は 章より あと なので、間に合わない）
 */
export function LaterLeave() {
  useLayoutEffect(() => leaving, []);
  return null;
}
