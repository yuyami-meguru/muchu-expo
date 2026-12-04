"use client";

/*
 * しろのなぞとき（ひみつのホーム）。v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
 * しろの 白い バンダナを そめようと したら、8 つの 色が 8 つの なぞの 中に かくれてしまった。なぞを とくと 色が 1 つ もどり、
 * しろの バンダナ（頭の 8 マス）と 下の 8 つの 札が その色に そまる。8 つ そろうと「さいごの なぞ」：
 * 8 つの こたえの はじめの 字を、色の じゅん（ドレミ…）に ならべると「それぞれのいろへ」→ しろが にじいろの バンダナを しめる。
 * なぞと こたえは secret-nazo-data.ts（こたえは かくした字。たしかめは .work/agent-nazo/check.mjs）
 * - はじめに出すのは しろ・8 色の札・なぞの カード 8 まいだけ。なぞは、カードを 押したときに 作る
 * - こたえ方は 3 つ（字は 打たない）：えらぶ（4〜6 こ）・字の札を ならべる（8〜10 まい）・色の けんばんを じゅんに おす。
 *   ならべる・おすは、マスが うまったら すぐ しらべる（ちがえば、マスが ゆれて 赤く。つぎに 押すと はじめから）
 * - ヒント：1 回 まちがえると 出る（［ヒントを 見る］でも）。3 回 まちがえると［こたえを みる］（とけた ことに なるが、コインは なし）
 * - とけたとき：その色の 音・はじめてなら addCoins(2)（さいごの なぞは 10。こたえを みたときは なし。1 つの なぞで 1 回だけ＝paid）・
 *   track("nazo")（その回で はじめて とけたとき。こたえを みたときも）。さいごの なぞで unlock("nazo")（さいごの 場面が 出てから）
 * - 記録はその端末だけ（localStorage の muchu-nazo。{ v: 1, solved, peek, tries, done, paid }。paid は コインを わたした なぞ＝［はじめから］でも 消さない）。
 *   読めない・書けないブラウザでも遊べる。［はじめから］は 2 回 押すと（とった コインと ひみつは そのまま）
 * - 音（［音を出す］の人だけ）：正解は その色の 音・ちがうと やわらかい 低い 音・さいごは ドレミファソラシド
 * - さいごの 場面は［とばす］で とばせる。動きを減らす設定では、はじめから 止まった 絵
 * - 確かめる用（手元の画面だけ）：window.__muchuNazo（solve・open・reset・peek）
 */
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { ART, COLORS, FINAL, RIDDLES, dec, type ArtName, type Fig, type PicName, type Riddle } from "./secret-nazo-data";
import { addCoins, getSaved, primeAudio, track, unlock, useSaved } from "./secret-store";
import { playNote } from "./secret-sound";
import { SoundSwitch } from "./secret-theater";
import "../secret-nazo.css";

type Rows = readonly string[];
const DEV = process.env.NODE_ENV !== "production";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
/** はじめて といた なぞ 1 つの コイン・さいごの なぞの コイン */
const COIN_ONE = 2;
const COIN_FIN = 10;
/** この回数 まちがえると［こたえを みる］ */
const PEEK_AT = 3;
const FIN = FINAL.id;
const IDS = RIDDLES.map((q) => q.id);
const ALL = [...IDS, FIN];
const byId = (id: string) => (id === FIN ? FINAL : RIDDLES.find((q) => q.id === id));

/* ───── 記録（localStorage の muchu-nazo） ───── */

const KEY = "muchu-nazo";
type Rec = { v: 1; solved: readonly string[]; peek: readonly string[]; tries: Readonly<Record<string, number>>; done: boolean; paid: readonly string[] };
const EMPTY: Rec = { v: 1, solved: [], peek: [], tries: {}, done: false, paid: [] };
let rec: Rec | null = null;
const subs = new Set<() => void>();

function load(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Record<keyof Rec, unknown>> | null;
    if (!o || typeof o !== "object") return EMPTY;
    const pickIds = (x: unknown, from: readonly string[]) => (Array.isArray(x) ? from.filter((id) => x.includes(id)) : []);
    const solved = pickIds(o.solved, IDS);
    const done = o.done === true && solved.length === IDS.length;
    const t = o.tries && typeof o.tries === "object" ? (o.tries as Record<string, unknown>) : {};
    const tries: Record<string, number> = {};
    for (const id of ALL) {
      const n = t[id];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) tries[id] = Math.min(n, 999);
    }
    return { v: 1, solved, peek: pickIds(o.peek, ALL).filter((id) => (id === FIN ? done : solved.includes(id))), tries, done, paid: pickIds(o.paid, ALL) };
  } catch {
    return EMPTY;
  }
}
const getRec = () => (rec ??= load());
function save(next: Rec) {
  rec = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは とけたまま */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    rec = load();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribe, getRec, () => EMPTY);
const isSolved = (r: Rec, id: string) => (id === FIN ? r.done : r.solved.includes(id));
/** もどった色（ビット 0 赤 … 7 ピンク） */
const maskOf = (r: Rec) => RIDDLES.reduce((m, q) => (r.solved.includes(q.id) ? m | (1 << q.color) : m), 0);

/* ───── 音（［音を出す］の人だけ） ───── */

/** 音を鳴らす。ns は高さ（ド＝0）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
/** 正解：その色の 音（と 1 つ上の 音） */
const soundRight = (c: number) => ring("bell", 0.4, [SCALE[c], SCALE[c] + 12], 0.16);
/** ちがう：やわらかい 低い 音 */
const soundWrong = () => ring("pluck", 0.45, [-10]);
/** さいご：ドレミファソラシド と、高い 和音 */
function soundFinal() {
  ring("box", 0.34, SCALE, 0.12, 0.05);
  ring("bell", 0.22, [12, 16, 19, 24], 0, 1.1);
}

/* ───── 絵 ───── */

const PICS = { fish: SPRITES.fish, nazo: SPRITES.nazo } as Record<PicName, Rows>;
for (const k of Object.keys(ART) as ArtName[]) PICS[k] = ART[k].split("/");
const SHIROS = new Map<number, Rows>();
/**
 * しろ（sprites.tsx の shiro）。頭の バンダナの 8 マス（1・2 行目の まん中）が、もどった色に そまる（左から ド…ド）。
 * full：にじいろの バンダナを しめた しろ（はちまきの所も 8 色・むすび目は ピンク）
 */
function shiroOf(mask: number, full = false): Rows {
  const key = full ? 256 : mask;
  const hit = SHIROS.get(key);
  if (hit) return hit;
  const rows = SPRITES.shiro.map((row, y) =>
    [...row]
      .map((ch, x) => {
        if ((y === 1 || y === 2) && x >= 5 && x <= 12) return full || mask & (1 << (x - 5)) ? COLORS[x - 5].px : ch;
        if (!full) return ch;
        if (y === 4 && x >= 2 && x <= 14) return COLORS[Math.floor(((x - 2) * 8) / 13)].px;
        return ch === "w" && ((y === 5 && x < 3) || (y === 6 && x < 2)) ? "h" : ch;
      })
      .join(""),
  );
  SHIROS.set(key, rows);
  return rows;
}
const widthOf = (r: Rows) => r[0]?.length ?? 1;
/** ドレミの けんばんの こたえを、けんばんの じゅんに（"そら" → [4, 5]） */
function notesOf(w: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < w.length; ) {
    const k = COLORS.findIndex((c) => w.startsWith(c.kana, i));
    if (k < 0) break;
    out.push(k);
    i += COLORS[k].kana.length;
  }
  return out;
}
/** まとまりごとに 折り返す文（まとまりの あいだは 空白。前が「、。！？」で 終わるとき・つぎが「（」で はじまるときは つめる） */
const Keep = ({ list }: { list: readonly string[] }) =>
  list.map((t, i) => (
    <Fragment key={t}>
      {i > 0 && !/[、。！？」）…]$/.test(list[i - 1]) && !t.startsWith("（") && " "}
      <span className="keep">{t}</span>
    </Fragment>
  ));

/* ───── 画面の部品 ───── */

/** しろと、ひとこと・8 色の札 */
function Stage({ r, say }: { r: Rec; say: readonly string[] }) {
  const mask = maskOf(r);
  const got = COLORS.filter((_, i) => mask & (1 << i));
  return (
    <div className={r.done ? "hs-nz-stage is-done" : "hs-nz-stage"}>
      <span className="hs-nz-me" aria-hidden="true">
        <Pixels rows={shiroOf(mask, r.done)} size={90} />
      </span>
      <p className="hs-nz-say">
        <Keep list={say} />
      </p>
      <div className="hs-nz-band">
        <p className="hs-nz-count">
          <span className="keep">もどった 色</span> <b>{got.length}</b>
          {" / 8"}
          <span className="sr-only">{got.length ? `（${got.map((c) => c.name).join("・")}）` : ""}</span>
        </p>
        <ol className="hs-nz-chips" aria-hidden="true">
          {COLORS.map((c, i) => (
            <li key={i} className={mask & (1 << i) ? "is-got" : undefined} style={{ "--c": c.hex } as CSSProperties}>
              {c.note}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** なぞの カード 8 まい（とけたら その色と こたえ）と、さいごの なぞ */
function Cards({ r, onOpen }: { r: Rec; onOpen: (id: string) => void }) {
  const all = r.solved.length === IDS.length;
  return (
    <ol className="hs-nz-cards">
      {RIDDLES.map((q, i) => {
        const ok = r.solved.includes(q.id);
        const c = COLORS[q.color];
        return (
          <li key={q.id}>
            <button type="button" data-id={q.id} className={ok ? "hs-nz-card is-ok" : "hs-nz-card"} style={ok ? ({ "--c": c.hex } as CSSProperties) : undefined} onClick={() => onOpen(q.id)}>
              <span className="hs-nz-no">{`なぞ ${i + 1}`}</span>
              <span className="hs-nz-kind">{q.kind}</span>
              {ok ? (
                <span className="hs-nz-got">
                  <span className="hs-nz-cn">{c.name}</span> <b>{dec(q.ans)}</b>
                  {r.peek.includes(q.id) && <span className="sr-only">（こたえを みた）</span>}
                </span>
              ) : (
                <span className="hs-nz-st">{r.tries[q.id] ? "取組中" : "未取組"}</span>
              )}
            </button>
          </li>
        );
      })}
      {all && (
        <li className="is-fin">
          <button type="button" data-id={FIN} className={r.done ? "hs-nz-card is-fin is-ok" : "hs-nz-card is-fin"} onClick={() => onOpen(r.done ? "end" : FIN)}>
            <span className="hs-nz-no">さいごの なぞ</span>
            {r.done ? (
              <span className="hs-nz-got">
                <b>{dec(FINAL.ans)}</b> <span className="hs-nz-st">さいごの 場面を もう一度</span>
              </span>
            ) : (
              <span className="hs-nz-st">{r.tries[FIN] ? "取組中" : "未取組"}</span>
            )}
          </button>
        </li>
      )}
    </ol>
  );
}

/** なぞの 図 */
function Figure({ f }: { f: Fig }) {
  if (f.t === "chain")
    return (
      <ol className="hs-nz-chain">
        {f.items.map((it, i) => (
          <li key={i} className={it.art ? undefined : "is-q"}>
            {it.art ? <Pixels rows={PICS[it.art]} size={widthOf(PICS[it.art]) * 3} /> : <span className="hs-nz-qbox" aria-hidden="true">？</span>}
            <span>{it.art ? it.label : <span className="sr-only">ここに 入る ものは？</span>}</span>
          </li>
        ))}
      </ol>
    );
  if (f.t === "pic")
    return (
      <div className="hs-nz-pic" role="img" aria-label={f.alt}>
        {f.arts.map((a) => (
          <Pixels key={a} rows={PICS[a]} size={widthOf(PICS[a]) * f.scale} />
        ))}
      </div>
    );
  if (f.t === "letter")
    return (
      <div className="hs-nz-letter">
        <Pixels rows={PICS[f.art]} size={widthOf(PICS[f.art]) * 5} label="たぬきの 絵" />
        <p className="hs-nz-paper">
          <small>てがみ</small>
          <b>{f.text}</b>
        </p>
      </div>
    );
  return (
    <p className="hs-nz-word">
      <span className="sr-only">{`「${f.text}」を うしろから よむ`}</span>
      {[...f.text].map((ch, i) => (
        <b key={i} aria-hidden="true">
          {ch}
        </b>
      ))}
      <span className="hs-nz-arrow" aria-hidden="true">
        ← よむ
      </span>
    </p>
  );
}

/** さいごの なぞの 図：8 つの こたえ（なぞの じゅん） */
function Answers() {
  return (
    <ol className="hs-nz-alist">
      {RIDDLES.map((q) => {
        const c = COLORS[q.color];
        return (
          <li key={q.id} style={{ "--c": c.hex } as CSSProperties}>
            <i aria-hidden="true" />
            <span>{c.name}</span>
            <b>{dec(q.ans)}</b>
          </li>
        );
      })}
    </ol>
  );
}

type Act = {
  tryAnswer: (q: Riddle, word: string) => boolean;
  peek: (q: Riddle) => void;
  open: (id: string) => void;
  back: (id: string) => void;
  next: (id: string) => string | null;
};
type Gain = { id: string; coin: number };

/** なぞ 1 つ（さいごの なぞも） */
function Puzzle({ q, no, r, act, gain }: { q: Riddle; no: number; r: Rec; act: Act; gain: Gain | null }) {
  const fin = q.id === FIN;
  const solved = isSolved(r, q.id);
  const tries = r.tries[q.id] ?? 0;
  const ans = dec(q.ans);
  const inp = q.input;
  const keys = inp.t === "keys";
  const [asked, setAsked] = useState(false);
  /** ならべた 札・おした けんばん（番号） */
  const [built, setBuilt] = useState<readonly number[]>([]);
  /** マスが うまって、ちがっていた */
  const [miss, setMiss] = useState(false);
  /** えらんで ちがっていた 選択肢 */
  const [bad, setBad] = useState<readonly number[]>([]);
  const [shake, setShake] = useState(0);
  const hintRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (asked) hintRef.current?.focus();
  }, [asked]);

  const labelOf = (k: number) => (keys ? COLORS[k].note : inp.t === "tiles" ? inp.tiles[k] : "");
  const wordOf = (b: readonly number[]) => b.map((k) => (keys ? COLORS[k].kana : labelOf(k))).join("");
  const shownKeys = solved && keys ? notesOf(ans) : built;
  const shown = solved ? (keys ? shownKeys.map(labelOf) : [...ans]) : built.map(labelOf);

  const push = (k: number) => {
    if (solved) return;
    const base = miss ? [] : built;
    if ((!keys && base.includes(k)) || base.length >= q.len) return;
    primeAudio();
    if (keys) ring("box", 0.4, [SCALE[k]]);
    else ring("pop", 0.2, [12]);
    const next = [...base, k];
    setMiss(false);
    setBuilt(next);
    if (next.length < q.len || act.tryAnswer(q, wordOf(next))) return;
    setMiss(true);
    setShake((s) => s + 1);
  };
  const pop = () => {
    if (miss) setMiss(false);
    setBuilt(miss ? [] : built.slice(0, -1));
  };
  const pick = (j: number) => {
    if (solved || inp.t !== "pick" || bad.includes(j)) return;
    if (act.tryAnswer(q, inp.opts[j])) return;
    setBad([...bad, j]);
  };

  const c = fin ? null : COLORS[q.color];
  const justNow = gain?.id === q.id;
  const peeked = r.peek.includes(q.id);
  const next = solved ? act.next(q.id) : null;
  const showHint = !solved && (asked || tries > 0);

  return (
    <div className={fin ? "hs-nz-q is-fin" : "hs-nz-q"}>
      <div className="hs-nz-qtop">
        <button type="button" className="hs-nz-b" onClick={() => act.back(q.id)}>
          一覧へ
        </button>
        <h3 className="hs-nz-qh" tabIndex={-1}>
          <span className="hs-nz-qno">{fin ? "さいごの なぞ" : `なぞ ${no}`}</span>
          {!fin && <span className="hs-nz-qkind">{q.kind}</span>}
        </h3>
      </div>
      <p className="hs-nz-qq">
        <Keep list={q.q} />
      </p>
      {q.fig && <Figure f={q.fig} />}
      {fin && <Answers />}

      {inp.t === "pick" ? (
        <ul className={inp.cols === 3 ? "hs-nz-opts is-3" : "hs-nz-opts"}>
          {inp.opts.map((o, j) => {
            const right = solved && o === ans;
            const wrong = bad.includes(j);
            const cls = ["hs-nz-opt", right && "is-right", wrong && "is-wrong", solved && !right && "is-dim"].filter(Boolean).join(" ");
            return (
              <li key={o}>
                <button type="button" className={cls} aria-disabled={solved || wrong || undefined} onClick={() => pick(j)}>
                  {o}
                  {right && <span className="sr-only">（こたえ）</span>}
                  {wrong && <span className="sr-only">（ちがう）</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <div key={shake} className={`hs-nz-slots${miss ? " is-miss" : ""}${solved ? " is-ok" : ""}${fin ? " is-fin" : ""}`}>
            {Array.from({ length: q.len }, (_, i) => {
              const k = shownKeys[i];
              const tint = fin ? COLORS[i] : keys && k !== undefined ? COLORS[k] : null;
              return (
                <span key={i} className="hs-nz-slot" style={tint ? ({ "--c": tint.hex } as CSSProperties) : undefined} aria-hidden="true">
                  <b>{shown[i] ?? ""}</b>
                  {fin && (
                    <small>
                      {COLORS[i].note}
                      <span>{COLORS[i].name}</span>
                    </small>
                  )}
                </span>
              );
            })}
            <span className="sr-only">{`こたえの マス（${q.len}\u00a0こ）：${shown.length ? shown.join(" ") : "から"}`}</span>
          </div>
          {!solved && (
            <>
              {inp.t === "tiles" ? (
                <ul className="hs-nz-tiles">
                  {inp.tiles.map((t, k) => {
                    const used = !miss && built.includes(k);
                    return (
                      <li key={k}>
                        <button type="button" className="hs-nz-tile" aria-disabled={used || undefined} aria-label={used ? `${t}（つかった）` : undefined} onClick={() => push(k)}>
                          {t}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <ul className="hs-nz-keys">
                  {COLORS.map((col, k) => (
                    <li key={k}>
                      <button type="button" className="hs-nz-key" style={{ "--c": col.hex } as CSSProperties} aria-label={`${k === 7 ? "高い " : ""}${col.note}（${col.name}）`} onClick={() => push(k)}>
                        <b>{col.note}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="hs-nz-edit">
                <button type="button" className="hs-nz-b" aria-disabled={!built.length || undefined} onClick={pop}>
                  {miss ? "ぜんぶ けす" : "1\u00a0字 けす"}
                </button>
              </div>
            </>
          )}
          <p className="sr-only" aria-live="polite">
            {!solved && built.length && !miss ? `いま：${built.map(labelOf).join(" ")}` : ""}
          </p>
        </>
      )}

      {!solved && (
        <div className="hs-nz-help">
          {showHint ? (
            <p ref={hintRef} className="hs-nz-hint" tabIndex={-1}>
              <b>ヒント</b>
              <span>
                <Keep list={q.hint} />
              </span>
            </p>
          ) : (
            <button type="button" className="hs-nz-b" onClick={() => setAsked(true)}>
              ヒントを 見る
            </button>
          )}
          {tries >= PEEK_AT && (
            <button type="button" className="hs-nz-b is-peek" onClick={() => act.peek(q)}>
              <span>こたえを みる</span>
              <small>コインは もらえないよ</small>
            </button>
          )}
        </div>
      )}

      {solved && !fin && c && (
        <div className={justNow ? "hs-nz-res is-new" : "hs-nz-res"} tabIndex={-1} style={{ "--c": c.hex } as CSSProperties}>
          <p className="hs-nz-res-h">{peeked ? "こたえ" : justNow ? "せいかい！" : "とけた なぞ"}</p>
          <p className="hs-nz-ans">
            <b>{[...ans][0]}</b>
            {[...ans].slice(1).join("")}
          </p>
          <p className="hs-nz-why">{dec(q.why)}</p>
          <p className="hs-nz-back">
            <i aria-hidden="true" />
            <span className="keep">{`${c.name}が もどった！`}</span>
            {justNow && gain.coin > 0 && <span className="hs-nz-coin">{`コイン +${gain.coin}`}</span>}
          </p>
          <div className="hs-nz-res-b">
            {next && (
              <button type="button" className="hm-btn hm-btn--main" onClick={() => act.open(next)}>
                {next === FIN ? "さいごの なぞへ" : "つぎの なぞへ"}
              </button>
            )}
            <button type="button" className="hm-btn" onClick={() => act.back(q.id)}>
              一覧へ もどる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** さいごの 場面：しろが にじいろの バンダナを しめる（play のあいだは 動く。［とばす］で 止まった 絵に） */
function Finale({ play, coin, found, onStop, onBack }: { play: boolean; coin: number; found: boolean; onStop: () => void; onBack: () => void }) {
  const ans = [...dec(FINAL.ans)];
  return (
    <div className={play ? "hs-nz-end is-play" : "hs-nz-end"} tabIndex={-1}>
      <div className="hs-nz-end-art" aria-hidden="true">
        <i className="hs-nz-rays" />
        {play && <Pixels rows={shiroOf(0)} size={162} className="hs-nz-end-w" />}
        <Pixels rows={shiroOf(255, true)} size={162} className="hs-nz-end-me" />
        {play && <b className="hs-nz-tie">ぎゅっ！</b>}
        {COLORS.map((c, k) => (
          <i key={k} className="hs-nz-spark" style={{ "--k": k, "--c": c.hex } as CSSProperties} />
        ))}
      </div>
      <p className="hs-nz-end-a">
        <span className="sr-only">{ans.join("")}</span>
        {ans.map((ch, i) => (
          <b key={i} aria-hidden="true" style={{ "--k": i, "--c": COLORS[i].hex } as CSSProperties}>
            {ch}
          </b>
        ))}
      </p>
      <p className="hs-nz-end-msg">
        <Keep list={["同じ白から、", "それぞれの色へ。"]} />
      </p>
      {/* 字が ぜんぶ 出おわったら（この 行が 出たら）、止まった 絵に */}
      <p className="hs-nz-end-sub" onAnimationEnd={play ? (e) => e.target === e.currentTarget && onStop() : undefined}>
        <Keep list={["8\u00a0つの なぞ、", "ぜんぶ とけたね。", "ありがとう！"]} />
        {coin > 0 && <span className="hs-nz-coin">{`コイン +${coin}`}</span>}
      </p>
      {found && !play && (
        <p className="hs-nz-found">
          <Keep list={["ひみつ「なぞときマスター」、", "見つけました！"]} />
        </p>
      )}
      <div className="hs-nz-end-b">
        {/* 同じ ボタンの まま 字を かえる（［とばす］を キーで 押した人の フォーカスが のこるように） */}
        <button type="button" className={play ? "hs-nz-b" : "hm-btn hm-btn--main"} onClick={play ? onStop : onBack}>
          {play ? "とばす" : "なぞの 一覧へ"}
        </button>
      </div>
    </div>
  );
}

/** ［はじめから］（2 回 押すと。4 秒で もとに もどる） */
function Reset({ onReset }: { onReset: () => void }) {
  const [ask, setAsk] = useState(false);
  const bag = useRef({ t: 0 });
  useEffect(() => {
    const b = bag.current;
    return () => window.clearTimeout(b.t);
  }, []);
  const press = () => {
    window.clearTimeout(bag.current.t);
    if (!ask) {
      setAsk(true);
      bag.current.t = window.setTimeout(() => setAsk(false), 4000);
      return;
    }
    setAsk(false);
    onReset();
  };
  return (
    <button type="button" className={ask ? "hs-nz-b is-ask" : "hs-nz-b"} onClick={press}>
      {ask ? <Keep list={["もう一度 おすと、", "はじめから"]} /> : "はじめから"}
    </button>
  );
}

/* ───── しろのなぞとき ───── */

type View = { t: "list" } | { t: "q"; id: string } | { t: "end"; play: boolean };

export function SecretNazo() {
  const r = useRec();
  const found = !!useSaved().found.nazo;
  const [view, setView] = useState<View>({ t: "list" });
  const [gain, setGain] = useState<Gain | null>(null);
  /** いちばん あたらしく もどった色（しろの ひとことに 使う） */
  const [newest, setNewest] = useState(-1);
  const [live, setLive] = useState("");
  const [step, setStep] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  /** 描いたあとに フォーカスを 移す所（CSS セレクタ） */
  const want = useRef<string | null>(null);

  useEffect(() => {
    const sel = want.current;
    want.current = null;
    const el = sel ? boxRef.current?.querySelector<HTMLElement>(sel) : null;
    if (!el) return;
    el.focus({ preventScroll: true });
    const b = el.getBoundingClientRect();
    if (b.top < 64 || b.bottom > window.innerHeight - 72) el.scrollIntoView({ block: b.height > window.innerHeight * 0.6 ? "start" : "center", behavior: calm() ? "auto" : "smooth" });
  }, [step]);

  // 確かめる用（手元の画面だけ。本番には入れない）
  useEffect(() => {
    if (!DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__muchuNazo = {
      /** はじめの n この なぞを とけた ことに（コイン・おねがいは なし。9 で さいごの なぞも） */
      solve(n = IDS.length) {
        save({ ...getRec(), solved: IDS.slice(0, n), done: n > IDS.length });
      },
      open(id: string) {
        setView(id === "end" ? { t: "end", play: false } : byId(id) ? { t: "q", id } : { t: "list" });
      },
      reset() {
        save(EMPTY);
        setView({ t: "list" });
      },
      peek: () => ({ rec: getRec(), view: document.querySelector(".hs-nz-box")?.getAttribute("data-view") }),
    };
    return () => {
      delete w.__muchuNazo;
    };
  }, []);

  /** 読み上げ（同じ文でも 読むように） */
  const tell = (s: string) => setLive((was) => (was === s ? `${s}\u00a0` : s));
  const focusLater = (sel: string) => {
    want.current = sel;
    setStep((n) => n + 1);
  };
  const open = (id: string) => {
    primeAudio();
    setGain(null);
    if (id === "end") {
      setView({ t: "end", play: !calm() });
      soundFinal();
      focusLater(".hs-nz-end");
      return;
    }
    setView({ t: "q", id });
    focusLater(".hs-nz-qh");
  };
  const back = (id: string) => {
    setGain(null);
    setView({ t: "list" });
    focusLater(`[data-id="${id}"]`);
  };
  /** id の つぎの、とけていない なぞ（なければ さいごの なぞ。それも とけていれば null） */
  const nextOf = (id: string) => {
    const cur = getRec();
    const at = IDS.indexOf(id);
    return [...IDS.slice(at + 1), ...IDS.slice(0, Math.max(0, at))].find((x) => !cur.solved.includes(x)) ?? (cur.done || id === FIN ? null : FIN);
  };

  /** とけた（peek：こたえを みた） */
  const win = (q: Riddle, peek: boolean) => {
    const cur = getRec();
    const fin = q.id === FIN;
    if (isSolved(cur, q.id)) return;
    const pay = !peek && !cur.paid.includes(q.id);
    save({
      ...cur,
      solved: fin ? cur.solved : [...cur.solved, q.id],
      done: cur.done || fin,
      peek: peek ? [...cur.peek, q.id] : cur.peek,
      paid: pay ? [...cur.paid, q.id] : cur.paid,
    });
    const coin = pay ? (fin ? COIN_FIN : COIN_ONE) : 0;
    if (coin) addCoins(coin);
    track("nazo");
    setGain({ id: q.id, coin });
    const got = coin ? `コイン +${coin}。` : "";
    if (fin) {
      const play = !calm();
      soundFinal();
      setView({ t: "end", play });
      tell(`${peek ? "こたえは" : "せいかい！"}「${dec(q.ans)}」。同じ白から、それぞれの色へ。${got}`);
      focusLater(".hs-nz-end");
      // ひみつは、さいごの 場面が 出てから（知らせが 絵に かぶらないように）
      window.setTimeout(() => unlock("nazo"), play ? 2600 : 700);
      return;
    }
    soundRight(q.color);
    setNewest(q.color);
    const left = IDS.length - cur.solved.length - 1;
    tell(`${peek ? "こたえは" : "せいかい！"}「${dec(q.ans)}」。${COLORS[q.color].name}が もどった！${got}${left ? `あと ${left}\u00a0つ。` : "さいごの なぞが あらわれた！"}`);
    focusLater(".hs-nz-res");
  };
  const act: Act = {
    tryAnswer(q, word) {
      primeAudio();
      const cur = getRec();
      if (isSolved(cur, q.id)) return true;
      if (word === dec(q.ans)) {
        win(q, false);
        return true;
      }
      const n = (cur.tries[q.id] ?? 0) + 1;
      save({ ...cur, tries: { ...cur.tries, [q.id]: n } });
      soundWrong();
      tell(n >= PEEK_AT ? "ちがうみたい。ヒントと、［こたえを みる］も あるよ。" : n === 1 ? "ちがうみたい。ヒントを 見てね。" : "ちがうみたい。もう一度！");
      return false;
    },
    peek(q) {
      primeAudio();
      win(q, true);
    },
    open,
    back,
    next: nextOf,
  };
  const reset = () => {
    save({ ...EMPTY, paid: getRec().paid });
    setView({ t: "list" });
    setGain(null);
    setNewest(-1);
    tell("はじめからに しました。とった コインと ひみつは、そのままです。");
    focusLater(".hs-nz-card");
  };

  // しろの ひとこと
  const n = r.solved.length;
  const left = IDS.length - n;
  const say = r.done
    ? ["にじいろの バンダナに", "なったよ。", "ありがとう！"]
    : left === 0
      ? ["8\u00a0つの 色が そろった！", "さいごの なぞが", "あらわれたよ。"]
      : newest >= 0 && r.solved.some((id) => byId(id)?.color === newest)
        ? [`${COLORS[newest].name}が もどった！`, `あと ${left}\u00a0つ。`]
        : n === 0
          ? ["たいへん！", "バンダナの 8\u00a0つの 色が、", "なぞの 中に", "かくれちゃった。"]
          : [`あと ${left}\u00a0つ。`, "なぞを といて、", "色を とりもどそう！"];

  const q = view.t === "q" ? byId(view.id) : undefined;
  return (
    <section className="hm-sec hs-nz" aria-labelledby="hs-nz-h">
      <div className="hm-wrap">
        <h2 id="hs-nz-h" className="hm-h2 px-title">
          しろの<wbr />なぞとき
        </h2>
        <p className="hm-lead">
          <span className="keep">しろから とどいた</span>{" "}
          <span className="keep">{"8\u00a0つの なぞ。"}</span>
          <span className="keep">ぜんぶ とくと、</span>
          <span className="keep">なにかが おこるよ。</span>
        </p>
        <div ref={boxRef} className="hs-nz-box" data-view={view.t === "q" ? view.id : view.t}>
          {view.t !== "end" && <Stage r={r} say={say} />}
          {view.t === "list" && <Cards r={r} onOpen={open} />}
          {q && <Puzzle key={q.id} q={q} no={IDS.indexOf(q.id) + 1} r={r} act={act} gain={gain} />}
          {view.t === "end" && <Finale play={view.play} coin={gain?.id === FIN ? gain.coin : 0} found={found} onStop={() => setView({ t: "end", play: false })} onBack={() => back(FIN)} />}
        </div>
        <div className="hs-nz-foot">
          {(n > 0 || Object.keys(r.tries).length > 0) && <Reset onReset={reset} />}
          <SoundSwitch className="hs-nz-sound" />
        </div>
        <p className="sr-only" aria-live="polite">
          {live}
        </p>
      </div>
    </section>
  );
}
