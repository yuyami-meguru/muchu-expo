"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Pixels, SPRITES, Sprite } from "@/components/pixel/sprites";
import { ENDS, NORMAL_ENDS, PAGES, SHIRO, endOf, type Art, type EndDef, type EndId, type PageId, type Prop, type Rows, type Scene } from "./secret-story-data";
import { getSaved, primeAudio, track, unlock } from "./secret-store";
import { playNote } from "./secret-sound";
import { SoundSwitch } from "./secret-theater";
import "../secret-story.css";

/*
 * v0.40.0（2026-12-01 ユーザー「10 周目も足す」）：しろのぼうけん。えらんで進むおはなし（ゲームブック）。
 * 万博が終わった次の日、しずかになった会場を、白い紙の子「しろ」が「自分の夢中の色」をさがして歩く。
 * - 1 ページ＝場面のドット絵・1〜3 行の文・えらぶボタン 2〜3 こ。ページ・文・絵の表は secret-story-data.ts
 * - 本のような見開き（広い画面は、左が絵・右が文。せまい画面は、絵が上・文が下）。［ひとつ もどる］［さいしょから］
 * - おわりは 8 つ。しろの白いバンダナが、8 色（ドレミファソラシドの順）のどれかに染まる。
 *   8 つ全部を見た人だけ、さいしょのページに「白い ページを めくる」があらわれて、ひみつの「まっしろの おわり」へ行ける
 * - 本の下に、見つけたおわりの一覧（見たおわりは色つき、見ていないおわりは灰色で「未発見」。ひみつのおわりは「？」）
 * - えらんだら、次のページの文へフォーカスを移す（読み上げの人が、続きを聞けるように）。
 *   本の中を選んでいるときは、数字キー 1〜4 でもえらべる（ほかの所では、数字キーはふつうのまま）
 * - 音（［音を出す］の人だけ）：ページをめくる音・おわりで、その色の音（赤＝ド … ピンク＝高いド）のチャイム
 * - どれかのおわりに着いたら、きょうのおねがい（track("story")）。8 つ全部で、ひみつ「8 つのおわり」（story）。
 *   まっしろのおわりで、ひみつ「まっしろのおわり」（story9）
 * - 見たおわりは、その端末の localStorage（muchu-story。{ v: 1, ends: [...] }）にだけ残す。読めない・書けないブラウザでも遊べる。
 *   いまどのページかは残さない（開き直すと、さいしょのページから）
 */

/* ───── 見たおわり（localStorage） ───── */

const KEY = "muchu-story";
type Rec = { v: 1; ends: EndId[] };
const EMPTY: Rec = { v: 1, ends: [] };
const END_IDS = new Set<string>(ENDS.map((e) => e.id));
let rec: Rec = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Rec> | null;
    const ends = Array.isArray(v?.ends) ? v.ends.filter((x): x is EndId => typeof x === "string" && END_IDS.has(x)) : [];
    return { v: 1, ends: [...new Set(ends)] };
  } catch {
    return EMPTY;
  }
}
function getRec() {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    rec = load();
  }
  return rec;
}
/** おわりを見た（はじめてなら fresh） */
function addEnd(id: EndId): { fresh: boolean; ends: readonly EndId[] } {
  const cur = getRec();
  if (cur.ends.includes(id)) return { fresh: false, ends: cur.ends };
  rec = { v: 1, ends: [...cur.ends, id] };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは見たまま */
  }
  for (const f of subs) f();
  return { fresh: true, ends: rec.ends };
}
function subscribe(f: () => void) {
  subs.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      rec = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribe, getRec, () => EMPTY);
const all8 = (ends: readonly EndId[]) => NORMAL_ENDS.every((e) => ends.includes(e));

/* ───── 音（［音を出す］の人だけ） ───── */

/** ページをめくる音（紙がすれる、小さな風の音） */
function flip() {
  if (!getSaved().sound) return;
  playNote({ n: 0, kind: "swish", v: 0.32 });
}
/** おわりのチャイム（その色の音から、ドミソのように上がる。まっしろは、ドレミファソラシドのあと、鐘の和音） */
function chime(e: EndDef) {
  if (!getSaved().sound) return;
  if (e.id === "white") {
    [0, 2, 4, 5, 7, 9, 11, 12].forEach((n, k) => playNote({ n: n + 12, kind: "box", v: 0.3 }, undefined, undefined, 0.2 + k * 0.09));
    [12, 16, 19, 24].forEach((n) => playNote({ n, kind: "bell", v: 0.2 }, undefined, undefined, 1));
    return;
  }
  [0, 4, 7, 12].forEach((d, k) => playNote({ n: e.note + d, kind: "bell", v: 0.3 }, undefined, undefined, 0.2 + k * 0.12));
}

/* ───── 場面の絵 ───── */

const rowsOf = (a: Art): Rows => (typeof a === "string" ? SPRITES[a] : a);
const widthOf = (r: Rows) => Math.max(...r.map((s) => s.length));

/** 絵 1 つ（場所は CSS の --x・--y・--w。単位は場面のマス） */
function PropArt({ p, i }: { p: Prop; i: number }) {
  const rows = rowsOf(p.a);
  const w = widthOf(rows);
  const style = { "--x": Math.round(p.x - w / 2), "--y": p.y, "--w": w, "--i": i, color: p.c } as CSSProperties;
  const cls = ["hs-st-p", p.flip && "is-flip", p.fx && `fx-${p.fx}`].filter(Boolean).join(" ");
  return <Pixels rows={rows} size={w * 3} className={cls} style={style} />;
}

/** しろ（おわりでは、ばんざいして、バンダナがその色に染まる） */
function ShiroArt({ s, end }: { s: Scene["shiro"]; end?: EndDef }) {
  const pose = s.pose ?? "stand";
  const rows = end ? SHIRO[pose].c : SHIRO[pose].w;
  const w = widthOf(rows);
  const style = { "--x": Math.round(s.x - w / 2), "--y": s.y, "--w": w } as CSSProperties;
  const cls = ["hs-st-p hs-st-shiro", s.flip && "is-flip", end && (end.id === "white" ? "is-rainbow" : "is-dye")].filter(Boolean).join(" ");
  return <Pixels rows={rows} size={w * 3} className={cls} style={style} />;
}

function SceneArt({ scene, end }: { scene: Scene; end?: EndDef }) {
  return (
    <div className={`hs-st-scene is-${scene.bg}${end ? ` is-e-${end.id}` : ""}`} aria-hidden="true">
      {scene.props.map((p, i) => (p.front ? null : <PropArt key={i} p={p} i={i} />))}
      <ShiroArt s={scene.shiro} end={end} />
      {scene.props.map((p, i) => (p.front ? <PropArt key={i} p={p} i={i} /> : null))}
    </div>
  );
}

/* ───── 本 ───── */

const START: readonly PageId[] = ["start"];
/** えらぶボタン 1 つ（to＝そのページへ・op＝おわりのページの［さいしょから］［もどる］） */
type Act = { label: string; to?: PageId; op?: "restart" | "back"; kind?: "secret" | "main" };

function Book() {
  const r = useRec();
  const [hist, setHist] = useState<readonly PageId[]>(START);
  // はじめて見たおわりのページ（「はじめての おわり！」を出す。もどって、また来たときは出さない）
  const [fresh, setFresh] = useState("");
  // えらんだ・もどった（このあと、次のページの文へフォーカスを移す。さいしょに描いたときは移さない）
  const moved = useRef(false);
  const bookRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  const id = hist[hist.length - 1];
  const page = PAGES[id];
  const end = page.end ? endOf(page.end) : undefined;
  const pageKey = `${hist.length}:${id}`;
  const done8 = all8(r.ends);
  const found = NORMAL_ENDS.filter((e) => r.ends.includes(e)).length;

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const t = textRef.current;
    const b = bookRef.current;
    if (!t || !b) return;
    t.focus({ preventScroll: true });
    // スマホ：下のボタンを押したあと、次のページの絵が画面の上に切れていたら、本の上まで動かす
    if (b.getBoundingClientRect().top < 56) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      b.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  }, [pageKey]);

  const go = (to: PageId) => {
    primeAudio();
    moved.current = true;
    const next = [...hist, to];
    setHist(next);
    const p = PAGES[to];
    flip();
    if (!p.end) {
      setFresh("");
      return;
    }
    const res = addEnd(p.end);
    setFresh(res.fresh ? `${next.length}:${to}` : "");
    chime(endOf(p.end));
    track("story");
    if (p.end === "white") unlock("story9");
    if (all8(res.ends)) unlock("story");
  };
  const back = () => {
    if (hist.length < 2) return;
    primeAudio();
    moved.current = true;
    setHist(hist.slice(0, -1));
    setFresh("");
    flip();
  };
  const restart = () => {
    if (hist.length < 2) return;
    primeAudio();
    moved.current = true;
    setHist(START);
    setFresh("");
    flip();
  };

  const secret = page.secret && done8 ? page.secret : null;
  const acts: Act[] = end
    ? [
        { label: "さいしょから もういちど", op: "restart", kind: "main" },
        { label: "ひとつ もどる", op: "back" },
      ]
    : [...page.choices.map((c) => ({ label: c.label, to: c.to })), ...(secret ? [{ label: secret.label, to: secret.to, kind: "secret" as const }] : [])];
  const run = (a: Act) => {
    if (a.to) go(a.to);
    else if (a.op === "back") back();
    else restart();
  };

  // 本の中を選んでいるときだけ、数字キーでえらぶ
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1) return;
    const n = "1234".indexOf(e.key);
    if (n < 0 || n >= acts.length) return;
    e.preventDefault();
    run(acts[n]);
  };

  return (
    <div ref={bookRef} className="hs-st-book" onKeyDown={onKey}>
      <div key={pageKey} className={end ? `hs-st-spread is-end is-e-${end.id}` : "hs-st-spread"} style={end ? ({ "--end": end.color, "--end-soft": end.soft } as CSSProperties) : undefined}>
        <div className="hs-st-left">
          <div className="hs-st-art">
            <SceneArt scene={page.scene} end={end} />
          </div>
        </div>
        <div className="hs-st-right">
          <div ref={textRef} className="hs-st-text" tabIndex={-1}>
            {end ? (
              <p className="hs-st-endh">
                <Sprite name="bandana" size={30} className="hs-st-endh-i" />
                <span>{end.title}</span>
                {fresh === pageKey && <span className="hs-st-new">はじめての おわり！</span>}
              </p>
            ) : (
              <p className="hs-st-place">{page.place}</p>
            )}
            {page.text.map((t) => (
              <p key={t} className="hs-st-line">
                {t}
              </p>
            ))}
            {page.msg && <p className="hs-st-msg">{page.msg}</p>}
            {end && end.id === "white" && <p className="hs-st-thanks">エンカレ夢中万博、ありがとう！</p>}
            {end && end.id !== "white" && (
              <p className="hs-st-count">
                <span className="keep">{`見つけた おわり ${found} / 8`}</span>
                {done8 && !r.ends.includes("white") && <span className="hs-st-hint">さいしょの ページに、白い 道が あらわれた……？</span>}
              </p>
            )}
          </div>
          <ol className="hs-st-choices">
            {acts.map((a, i) => (
              <li key={a.label}>
                <button type="button" className={a.kind ? `hs-st-choice is-${a.kind}` : "hs-st-choice"} onClick={() => run(a)}>
                  <span className="hs-st-num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="hs-st-label">{a.label}</span>
                  {a.kind === "secret" && <Sprite name="sparkle" size={22} className="hs-st-spark" />}
                </button>
              </li>
            ))}
          </ol>
          {!end && (
            <div className="hs-st-nav">
              <button type="button" onClick={back} disabled={hist.length < 2}>
                ひとつ もどる
              </button>
              <button type="button" onClick={restart} disabled={hist.length < 2}>
                さいしょから
              </button>
              <span className="hs-st-pno" aria-hidden="true">{`${hist.length} ページめ`}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 見つけたおわりの一覧（8 色のバンダナと、ひみつの「？」） */
function EndList() {
  const r = useRec();
  const found = NORMAL_ENDS.filter((e) => r.ends.includes(e)).length;
  return (
    <div className="hs-st-ends">
      <p className="hs-st-ends-t">
        見つけた おわり <b>{found}</b>
        {" / 8"}
      </p>
      <ul className="hs-st-ends-list">
        {ENDS.map((e) => {
          const got = r.ends.includes(e.id);
          if (e.id === "white")
            return (
              <li key={e.id} className={got ? "is-got is-white" : "is-q"}>
                {got ? (
                  <Sprite name="bandana" size={34} style={{ color: "#ffffff" }} />
                ) : (
                  <span className="hs-st-q" aria-hidden="true">
                    ？
                  </span>
                )}
                <span className="hs-st-end-n">{got ? "白" : "？"}</span>
                <span className="sr-only">{got ? "ひみつの おわり（見つけた）" : "ひみつの おわり（未発見）"}</span>
              </li>
            );
          return (
            <li key={e.id} className={got ? "is-got" : undefined} style={{ "--c": e.color } as CSSProperties}>
              <Sprite name="bandana" size={34} />
              <span className="hs-st-end-n">{got ? e.name : "未発見"}</span>
              {got && <span className="sr-only">の おわり（見つけた）</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function SecretStory() {
  return (
    <section className="hm-sec hs-st" aria-labelledby="hs-st-h">
      <div className="hm-wrap">
        <h2 id="hs-st-h" className="hm-h2 px-title">
          しろのぼうけん
        </h2>
        <p className="hm-lead">
          <span className="keep">白い紙の子「しろ」と、</span>
          <span className="keep">しずかになった会場を歩く、</span>
          <span className="keep">えらんで進むおはなし。</span>{" "}
          <span className="keep">おわりは 8 つ。</span>
          <span className="keep">しろの白いバンダナは、</span>
          <span className="keep">何色にそまるかな。</span>
        </p>
        <Book />
        <div className="hs-st-foot">
          <EndList />
          <div className="hs-st-play">
            <p className="hs-st-keys">数字キーの 1・2・3 でも、えらべます。</p>
            <SoundSwitch className="hs-st-sound" />
          </div>
        </div>
      </div>
    </section>
  );
}
