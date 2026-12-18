"use client";

/*
 * しろのおきがえ（ひみつのホーム）。v0.43.0（2026-12-02 ユーザー「13 周目も足す」）。
 * 夢中コイン（secret-store.ts。遊び・ひみつ・おねがい・来た日で たまる）で しろの服を買って、着せる。服の絵・記録・着た姿は secret-shiro.tsx。
 * - 所は 5 つ（ぼうし・かお・くび・てもち・せなか）。1 つの所に 1 つ。服は 32 こと、いつもの白いバンダナ。白いバンダナ・ほっぺ・お花は、はじめから もっている
 * - もっていない服を押すと「ためし着」（しろが着て見せるだけ）→［買う（N コイン）］［やめる］。足りないときは、あと何コインかだけ言う（せかさない）
 * - もっている服を押すと着る、着ているものを押すと ぬぐ。8 色の服は、着ているときに色をかえられる
 * - ［ぜんぶ ぬぐ］・［おまかせ］（もっているものから）・［写真をとる］（8 色の背景。保存のしかたは白紙ふくわらいと同じ）
 * - 着るたびに（白いバンダナのほか。買ってすぐ着たときも）きょうのおねがい track("closet")。［おまかせ］は、新しく着たものがあれば 1 回。
 *   3 つ以上 同時に着たら、ひみつ「おしゃれなしろ」unlock("closet")。ためし着は、どちらも数えない
 * - 買うときは、コインを払えてから服を足す（払えなければ、服は足さない）
 * - キーボード：カード・色・タブは、ふつうのボタン。ためし着したら［買う］（足りないときは［やめる］）へ移り、Escape で やめる（カードへもどる）
 * - 音（［音を出す］の人だけ）：着る・ぬぐ・ためし着・買う・色・写真。動きを減らす設定：ゆれる・まばたき・はねる・きらきらを しない
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { DYE_NAMES, DYES, figureOf, getCloset, itemOf, ITEMS, nameOf, owns, PathList, pieceOf, PLAIN, saveCloset, SLOTS, STAGE, tintOf, useCloset, type Closet, type Item, type Look, type SlotId } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, COIN, getSaved, primeAudio, spendCoins, todayKey, track, unlock, useCoins } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-closet.css";

const FILE = "muchu-shiro.png";
/** 夢中コイン（まん中は、ひし形に広げた白いバンダナ） */
const COIN_ART = ["...kkkkk...", ".kkyyyyykk.", ".kywyyyyyk.", "kywyykyyyOk", "kwyykwkyyOk", "kyykwwwkyOk", "kyyykwkyyOk", "kyyyykyyyOk", ".kyyyyyyOk.", ".kkyOOOOkk.", "...kkkkk..."];
/** まばたき（目を白くぬって、下に線） */
const LIDS = "M10 7h1v2h-1zM13 7h1v2h-1z";
const LASH = "M9 8h2v1h-2zM13 8h2v1h-2z";

/** コインの ためかた（増え方は secret-store.ts の COIN。「|」は、折り返してよい所） */
const HOW: readonly (readonly [string, string])[] = [
  ["ひみつを|1\u00a0つ 見つける", `+${COIN.secret}`],
  ["きょうのおねがいを|1\u00a0つ かなえる", `+${COIN.mission}`],
  ["きょうのおねがいを|3\u00a0つ ぜんぶ かなえる", `さらに +${COIN.all}`],
  [`このページで 遊ぶ|（1\u00a0日 ${COIN.playMax}\u00a0コインまで）`, `1\u00a0回 +${COIN.play}`],
  ["その日 はじめて来る", `+${COIN.visit}`],
];

/** しろのことば（左上の小さなふきだし。ぼうしに かぶらないように、4 字まで） */
const SAY = {
  wear: ["にあう？", "えへへ", "すき！", "いえい！"],
  off: ["ふう", "すっきり"],
  look: ["どう？", "わくわく", "いいな"],
  buy: ["やった！", "わーい！"],
  auto: ["じゃん！", "どう？", "きまり！"],
  bare: ["しろだよ"],
};

/* ───── 小さな道具（乱数・画面の設定は、押したときだけ） ───── */

const rnd = () => Math.random();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** 音（［音を出す］の人だけ。n は ド＝0 からの半音） */
const tone = (n: number, kind: NoteKind, v: number, delay = 0) => {
  if (getSaved().sound) playNote({ n, kind, v }, undefined, undefined, delay);
};
const coinText = (n: number) => `${n}\u00a0コイン`;
/** 着ているもの（所の順） */
const wornOf = (look: Pick<Look, "wear">) => SLOTS.flatMap((s) => itemOf(look.wear[s.id]) ?? []);

/** 服の小さな絵。ghost は、うすい しろの上に（どこに着るか分かるように） */
function Piece({ item, tint, size, ghost = false }: { item: Item; tint: number; size: number; ghost?: boolean }) {
  const { paths, box } = pieceOf(item, tint);
  // 四角に。一覧では、小さな服も 14 マスより大きくは広げない
  const s = Math.max(box[2] - box[0], box[3] - box[1], ghost ? 14 : 0) + (ghost ? 2 : 0);
  return (
    <svg viewBox={`${(box[0] + box[2] - s) / 2} ${(box[1] + box[3] - s) / 2} ${s} ${s}`} width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      {ghost && (
        <g opacity={0.28}>
          <PathList paths={figureOf({ wear: {}, tint: {} }).under} />
        </g>
      )}
      <PathList paths={paths} />
    </svg>
  );
}

const CoinIcon = ({ size = 22 }: { size?: number }) => <Pixels rows={COIN_ART} size={size} className="hs-kc-coin" />;
const Name = ({ item }: { item: Item }) => item.name.split("|").map((w) => <span key={w} className="keep">{w}</span>);

/* ───── 写真（canvas。1080 × 1350。ほかの「画像で保存」と同じ 8 色のふち） ───── */

async function photoBlob(look: Look, bg: number, font: string): Promise<Blob> {
  const [W, H, T, CELL] = [1080, 1350, 20, 30];
  const names = wornOf(look).map(nameOf).join("・") || "いつもの 白いバンダナ";
  const foot = `${todayKey().replace(/-/g, ".")}　エンカレ夢中万博`;
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, `しろのおきがえ${names}${foot}`), wait(1500)]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const x = cv.getContext("2d");
  if (!x) throw new Error("no canvas");
  const box = (c: string, l: number, t: number, w: number, h: number) => {
    x.fillStyle = c;
    x.fillRect(l, t, w, h);
  };
  box("#fbfaf6", 0, 0, W, H);
  for (let i = 0; i * T < W; i++) for (const [k, t] of [[i, 0], [i + 4, H - T]]) box(DYES[k % 8], i * T, t, T, T);
  for (let j = 1; (j + 1) * T <= H; j++) for (const [k, l] of [[j + 2, 0], [j + 6, W - T]]) box(DYES[k % 8], l, j * T, T, T);
  // 写真の所（背景の色・たがいちがいの小さな ひし形（バンダナ）・ゆか）
  const [L, TOP, PW, PH] = [66, 66, W - 132, 930];
  box("#1f2547", L - 6, TOP - 6, PW + 12, PH + 12);
  x.save();
  x.beginPath();
  x.rect(L, TOP, PW, PH);
  x.clip();
  box(DYES[bg], L, TOP, PW, PH);
  x.fillStyle = "rgb(255 255 255 / 26%)";
  for (let k = 0; k < 81; k++) {
    const j = Math.floor(k / 9);
    x.fill(new Path2D(`M${L + 60 + (k % 9) * 120 + (j % 2) * 60} ${TOP + 32 + j * 96}l18 18-18 18-18-18z`));
  }
  box("#fbfaf6", L, TOP + PH - 150, PW, 150);
  box("#1f2547", L, TOP + PH - 150, PW, 6);
  // しろ（いちばん下に、かげ）
  x.translate(W / 2 - (STAGE.x + STAGE.w / 2) * CELL, TOP + PH - 46 - 19 * CELL);
  x.scale(CELL, CELL);
  box("rgb(31 37 71 / 18%)", 4, 18, 12, 1);
  const f = figureOf(look);
  for (const p of [...f.under, ...f.over]) {
    x.fillStyle = p.fill;
    x.fill(new Path2D(p.d));
  }
  x.restore();
  const text = (s: string, cy: number, size: number, color: string) => {
    x.font = `${size}px ${font}`;
    const w = x.measureText(s).width;
    if (w > W - 160) x.font = `${Math.floor((size * (W - 160)) / w)}px ${font}`;
    Object.assign(x, { textAlign: "center", textBaseline: "middle", fillStyle: color });
    x.fillText(s, W / 2, cy);
  };
  text("しろのおきがえ", 1082, 64, "#1f2547");
  text(names, 1172, 40, "#4c3ec9");
  text(foot, H - 74, 30, "#434a74");
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
  cv.width = cv.height = 0;
  if (!blob) throw new Error("no image");
  return blob;
}

/* ───── 画面 ───── */

export function SecretCloset() {
  const coins = useCoins();
  const closet = useCloset();
  const headRef = useRef<HTMLHeadingElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dlgRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const photoRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  /** さいごに、キーボードで押したか（指・マウスなら、フォーカスを動かさない） */
  const byKey = useRef(false);

  const [slot, setSlot] = useState<SlotId>("hat");
  /** ためし着している服 */
  const [tryId, setTryId] = useState<string | null>(null);
  const [how, setHow] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [bg, setBg] = useState(4);
  /** しろのことばと動き（n が変わるたびに、はねる） */
  const [react, setReact] = useState({ n: 0, text: "", spark: false });
  const [msg, setMsg] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  /** この章を使っているあいだだけ、コインの数の変化を読み上げる（ほかの遊びのじゃまをしない） */
  const [inside, setInside] = useState(false);

  // 手元（next dev）で確かめるときだけ
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __muchuCloset?: unknown };
    w.__muchuCloset = { coins: addCoins, get: getCloset, set: saveCloset, items: ITEMS, figureOf };
    return () => {
      delete w.__muchuCloset;
    };
  }, []);
  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const wanted = itemOf(tryId ?? undefined);
  const trying = wanted && !owns(closet, wanted) ? wanted : undefined;
  const look: Look = trying ? { ...closet, wear: { ...closet.wear, [trying.slot]: trying.id } } : closet;
  const fig = figureOf(look);
  const worn = wornOf(closet);
  const wornText = worn.map(nameOf).join("・") || "いつもの 白いバンダナ";
  const lack = trying ? Math.max(0, trying.price - coins) : 0;
  /** いまの所で着ている、8 色の服 */
  const inSlot = itemOf(closet.wear[slot]);
  const dyeable = inSlot?.tint !== undefined ? inSlot : undefined;
  const goods = ITEMS.filter((x) => x.price > 0);
  const got = goods.filter((x) => owns(closet, x)).length;

  /** しろが見える所まで（見えていれば、動かさない） */
  const showStage = () => requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }));
  const cheer = (list: readonly string[], spark = false) => {
    setReact((r) => ({ n: r.n + 1, text: pick(list), spark }));
    showStage();
  };
  const focusSoon = (get: () => HTMLElement | null | undefined) => {
    if (byKey.current) requestAnimationFrame(() => get()?.focus());
  };
  const cardOf = (id: string) => listRef.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);

  /* ── 着る・ぬぐ・ためす・買う ── */

  /** 着たあと：おねがい（新しく着たとき）・ひみつ（3 つ以上） */
  const reward = (wear: Closet["wear"], fresh: boolean) => {
    if (fresh) track("closet");
    if (Object.keys(wear).length >= 3) unlock("closet");
  };

  const takeOff = (x: Item) => {
    const c = getCloset();
    const wear = { ...c.wear };
    delete wear[x.slot];
    saveCloset({ ...c, wear });
    cheer(SAY.off);
    tone(4, "pop", 0.4);
    setMsg(`「${nameOf(x)}」を ぬぎました`);
  };

  const stopTry = () => {
    const id = tryId;
    setTryId(null);
    tone(2, "pop", 0.35);
    setMsg("ためし着を やめました");
    if (id) focusSoon(() => cardOf(id));
  };

  const tap = (x: Item) => {
    primeAudio();
    const c = getCloset();
    if (x.id !== PLAIN && !owns(c, x)) {
      if (tryId === x.id) return stopTry();
      setTryId(x.id);
      cheer(SAY.look);
      tone(7, "pluck", 0.4);
      const short = x.price - getSaved().coins;
      setMsg(`「${nameOf(x)}」を ためし着しています。${coinText(x.price)}。${short > 0 ? `買うには、あと ${coinText(short)}` : ""}`);
      return focusSoon(() => dlgRef.current?.querySelector("button"));
    }
    setTryId(null);
    // いつもの白いバンダナ＝ぼうしを ぬぐ
    const now = itemOf(c.wear[x.slot]);
    if (now && (x.id === PLAIN || now.id === x.id)) return takeOff(now);
    if (x.id === PLAIN) {
      cheer(SAY.bare);
      tone(7, "pop", 0.4);
      return setMsg("いつもの 白いバンダナです");
    }
    const wear = { ...c.wear, [x.slot]: x.id };
    saveCloset({ ...c, wear });
    cheer(SAY.wear);
    tone(7, "pop", 0.5);
    tone(12, "box", 0.3, 0.06);
    setMsg(`「${nameOf(x)}」を 着ました`);
    reward(wear, true);
  };

  const buy = () => {
    if (!trying) return;
    primeAudio();
    const c = getCloset();
    // 払えてから、服を足す（ほかのタブで使って足りなくなったときは、足さない）
    if (owns(c, trying)) return setTryId(null);
    if (!spendCoins(trying.price)) {
      tone(-3, "pop", 0.3);
      return setMsg("コインが たりませんでした");
    }
    const { id, slot: at } = trying;
    const wear = { ...c.wear, [at]: id };
    saveCloset({ ...c, own: [...c.own, id], wear });
    setTryId(null);
    cheer(SAY.buy, true);
    [12, 16, 19, 24].forEach((n, i) => tone(n, "chip", 0.4, i * 0.08));
    focusSoon(() => cardOf(id));
    reward(wear, true);
    setMsg(`「${nameOf(trying)}」を 買って、着ました。のこり ${coinText(getSaved().coins)}`);
  };

  const dye = (x: Item, i: number) => {
    primeAudio();
    const c = getCloset();
    saveCloset({ ...c, tint: { ...c.tint, [x.id]: i } });
    tone(SCALE[i], "box", 0.5);
    setMsg(`「${nameOf(x)}」を ${DYE_NAMES[i]}に しました`);
  };

  const strip = () => {
    primeAudio();
    setTryId(null);
    saveCloset({ ...getCloset(), wear: {} });
    cheer(SAY.bare);
    tone(4, "pop", 0.4);
    setMsg("ぜんぶ ぬぎました。いつもの 白いバンダナです");
  };

  /** おまかせ：もっているものから、いまとちがう組み合わせを */
  const auto = () => {
    primeAudio();
    const c = getCloset();
    const mine = ITEMS.filter((x) => x.id !== PLAIN && owns(c, x));
    const pools = SLOTS.map((s) => mine.filter((x) => x.slot === s.id)).filter((a) => a.length);
    let wear: Partial<Record<SlotId, string>> = {};
    for (let i = 0; i < 30; i++) {
      wear = Object.fromEntries(pools.filter(() => rnd() < 0.8).map((a) => [a[0].slot, pick(a).id]));
      if (Object.keys(wear).length && SLOTS.some((s) => wear[s.id] !== c.wear[s.id])) break;
    }
    if (!Object.keys(wear).length) wear = { [mine[0].slot]: mine[0].id };
    setTryId(null);
    saveCloset({ ...c, wear });
    cheer(SAY.auto);
    tone(0, "swish", 0.35);
    [0, 4, 7].forEach((n, i) => tone(n, "box", 0.4, 0.12 + i * 0.09));
    setMsg(`おまかせで、${wornOf({ wear }).map((x) => `「${nameOf(x)}」`).join("")}を 着ました`);
    reward(wear, SLOTS.some((s) => wear[s.id] && wear[s.id] !== c.wear[s.id]));
  };

  /* ── 写真 ── */

  const closePhoto = () => {
    setPhoto(false);
    focusSoon(() => photoRef.current);
  };
  const openPhoto = () => {
    primeAudio();
    if (photo) return closePhoto();
    setTryId(null);
    setPhoto(true);
    setSaid("");
    tone(12, "chip", 0.3);
    setMsg("写真の 背景の色を えらんで、［とる］を押してください");
    focusSoon(() => saveRef.current);
    showStage();
  };
  /** 保存（白紙ふくわらいと同じ：スマホは「共有」から → できなければ画像を大きく見せて長押し。パソコンはファイル） */
  const save = async () => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const h = headRef.current;
      const blob = await photoBlob(closet, bg, (h ? getComputedStyle(h).fontFamily : "") || "sans-serif");
      setFlash((n) => n + 1);
      tone(12, "swish", 0.4);
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろのおきがえ" });
          setSaid("写真を、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        setSaid("写真を出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      [0, 7, 12].forEach((n, k) => tone(n, "bell", 0.35, k * 0.08));
      setSaid(`写真を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };
  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };

  /* ── 見た目 ── */

  const colors = (label: string, on: number, set: (i: number) => void) => (
    <div className="hs-kc-colors" role="group" aria-label={label}>
      {DYES.map((c, i) => (
        <button key={c} type="button" className="hs-kc-color" style={{ "--c": c } as CSSProperties} aria-label={DYE_NAMES[i]} aria-pressed={on === i} onClick={() => set(i)} />
      ))}
    </div>
  );

  const card = (x: Item) => {
    const own = owns(closet, x);
    const on = x.id === PLAIN ? !closet.wear.hat : closet.wear[slot] === x.id;
    const now = trying?.id === x.id;
    const cls = ["hs-kc-item", own ? "is-own" : x.price > coins ? "is-far" : "", on ? "is-on" : "", now ? "is-try" : ""].filter(Boolean).join(" ");
    return (
      <li key={x.id}>
        <button type="button" data-id={x.id} className={cls} aria-pressed={on || now} onClick={() => tap(x)}>
          <span className="hs-kc-pic">
            <Piece item={x} tint={tintOf(closet, x)} size={64} ghost />
            {x.tint !== undefined && (
              <small className="hs-kc-8">
                <span className="sr-only">（</span>8&nbsp;色<span className="sr-only">から えらべる）</span>
              </small>
            )}
          </span>
          <span className="hs-kc-name">
            <Name item={x} />
          </span>
          <span className="hs-kc-st">
            {now || on || own ? (
              now ? "ためし着中" : on ? "そうび中" : "もっている"
            ) : (
              <>
                <CoinIcon />
                <b>{x.price}</b>
                <span className="sr-only">コイン</span>
              </>
            )}
          </span>
        </button>
      </li>
    );
  };

  return (
    <section
      className="hm-sec hs-kc"
      aria-labelledby="hs-kc-h"
      onFocus={() => setInside(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setInside(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || preview) return;
        byKey.current = true;
        if (trying) stopTry();
        else if (photo) closePhoto();
      }}
    >
      <div className="hm-wrap">
        <h2 id="hs-kc-h" ref={headRef} className="hm-h2 px-title">
          しろの
          <wbr />
          おきがえ
        </h2>
        <p className="hm-lead">
          <span className="keep">遊んで ためた「夢中コイン」で、</span>
          <span className="keep">しろを きせかえよう。</span>
          <span className="keep">買う前に、ためし着も できるよ。</span>
        </p>

        <div className="hs-kc-top">
          <p className="hs-kc-coins" aria-live={inside ? "polite" : "off"} aria-atomic="true">
            <CoinIcon size={33} />
            <span>夢中コイン</span> <b key={coins}>{coins}</b>
          </p>
          <button type="button" className="hs-kc-chip" aria-expanded={how} aria-controls="hs-kc-how" onClick={() => setHow(!how)}>
            ためかた
            <span aria-hidden="true">{how ? "▲" : "▼"}</span>
          </button>
        </div>
        <ul id="hs-kc-how" className="hs-kc-how" hidden={!how}>
          {HOW.map(([what, n]) => (
            <li key={what}>
              <span>{what.split("|").flatMap((w) => [<span key={w} className="keep">{w}</span>, " "])}</span>
              <b>{n}</b>
            </li>
          ))}
        </ul>

        <div className="hs-kc-game" onClickCapture={(e) => void (byKey.current = e.detail === 0)}>
          <div className="hs-kc-left">
            <div className="hs-kc-room">
              <div ref={stageRef} className={photo ? "hs-kc-stage is-photo" : "hs-kc-stage"} style={{ "--bg": DYES[bg] } as CSSProperties}>
                <svg className="hs-kc-fig" viewBox={`${STAGE.x} ${STAGE.y} ${STAGE.w} ${STAGE.h}`} shapeRendering="crispEdges" role="img" aria-label={`しろ（${trying ? `${nameOf(trying)}を ためし着中` : wornText}）`}>
                  <path d="M4 18h12v1h-12z" fill="#1f2547" opacity={0.18} />
                  <g key={react.n} className={react.n ? "hs-kc-kid is-hop" : "hs-kc-kid"}>
                    <PathList paths={fig.under} />
                    {look.wear.face !== "wink" && (
                      <g className="hs-kc-blink">
                        <path d={LIDS} fill="#ffffff" />
                        <path d={LASH} fill="#1f2547" />
                      </g>
                    )}
                    <PathList paths={fig.over} />
                  </g>
                </svg>
                {react.text && (
                  <span key={react.n} className="hs-kc-bubble" aria-hidden="true">
                    {react.text}
                  </span>
                )}
                {react.spark && [0, 1, 2, 3].map((i) => <Sprite key={`${react.n}-${i}`} name="sparkle" size={27} className={`hs-kc-sp s${i}`} />)}
                {flash > 0 && <span key={`f${flash}`} className="hs-kc-flash" aria-hidden="true" />}
              </div>

              <div ref={dlgRef} className={trying ? "hs-kc-dlg is-try" : "hs-kc-dlg"}>
                {trying ? (
                  <>
                    <p className="hs-kc-tag">ためし着中</p>
                    <p className="hs-kc-name2">
                      <Name item={trying} />
                      {lack > 0 && <small>{`買うには、あと ${coinText(lack)}`}</small>}
                    </p>
                    <div className="hs-kc-row">
                      {lack === 0 && (
                        <button type="button" className="hm-btn hm-btn--main" onClick={buy}>
                          <span>
                            買う<span className="keep">{`（${coinText(trying.price)}）`}</span>
                          </span>
                        </button>
                      )}
                      <button type="button" className="hm-btn" onClick={stopTry}>やめる</button>
                    </div>
                  </>
                ) : photo ? (
                  <>
                    <p className="hs-kc-tag">写真</p>
                    <p className="hs-kc-name2">はい、チーズ！</p>
                  </>
                ) : dyeable ? (
                  <>
                    <p className="hs-kc-tag">色を えらぶ</p>
                    {colors(`${nameOf(dyeable)}の 色`, tintOf(closet, dyeable), (i) => dye(dyeable, i))}
                  </>
                ) : (
                  <>
                    <p className="hs-kc-tag">いまの しろ</p>
                    <ul className="hs-kc-now">
                      {(worn.length ? worn : [ITEMS[0]]).map((x) => (
                        <li key={x.id}>
                          <Name item={x} />
                        </li>
                      ))}
                    </ul>
                    {worn.length < 3 && (
                      <p className="hs-kc-hint">
                        <span className="keep">ほしい物を</span> <span className="keep">押すと、</span>
                        <span className="keep">ためし着！</span>
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {photo ? (
            <div className="hs-kc-shop hs-kc-photo">
              <p className="hs-kc-h3">背景の 色</p>
              {colors("背景の 色", bg, (i) => {
                primeAudio();
                setBg(i);
                tone(SCALE[i], "box", 0.4);
              })}
              <div className="hs-kc-row">
                <button ref={saveRef} type="button" className="hm-btn hm-btn--main" aria-busy={busy} onClick={() => void save()}>
                  <Sprite name="camera" size={30} />
                  {busy ? "とっています…" : "とる（画像で保存）"}
                </button>
                <button type="button" className="hm-btn" onClick={closePhoto}>もどる</button>
              </div>
              <p className="hs-kc-said" aria-live="polite">{said}</p>
            </div>
          ) : (
            <div className="hs-kc-shop">
              <div className="hs-kc-tabs" role="group" aria-label="きせる所">
                {SLOTS.map((s) => {
                  const icon = itemOf(s.icon);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className="hs-kc-tab"
                      aria-pressed={slot === s.id}
                      onClick={() => {
                        primeAudio();
                        setSlot(s.id);
                        tone(0, "pop", 0.25);
                      }}
                    >
                      {icon && <Piece item={icon} tint={icon.tint ?? 0} size={26} />}
                      {s.name}
                      {closet.wear[s.id] && (
                        <i className="hs-kc-dot">
                          <span className="sr-only">（着ています）</span>
                        </i>
                      )}
                    </button>
                  );
                })}
              </div>
              <ul key={slot} ref={listRef} className="hs-kc-list" aria-label={`${SLOTS.find((s) => s.id === slot)?.name}の 一覧`}>
                {ITEMS.filter((x) => x.slot === slot).map(card)}
              </ul>
              <p className="hs-kc-sum">{`あつめた服 ${got} / ${goods.length}${got === goods.length ? "　ぜんぶ そろった！" : ""}`}</p>
            </div>
          )}

          <div className="hs-kc-acts">
            <button type="button" className="hm-btn" aria-disabled={(!worn.length && !trying) || undefined} onClick={strip}>
              <span className="keep">ぜんぶ</span> <span className="keep">ぬぐ</span>
            </button>
            <button type="button" className="hm-btn" onClick={auto}>
              <span>
                おまかせ
                <small>もっているものから</small>
              </span>
            </button>
            <button ref={photoRef} type="button" className="hm-btn" aria-pressed={photo} onClick={openPhoto}>
              <span className="keep">写真を</span>
              <span className="keep">とる</span>
            </button>
          </div>
        </div>

        <div className="hs-kc-bar">
          <SoundSwitch />
        </div>
        <p className="sr-only" aria-live="polite">{msg}</p>

        {preview && (
          <div
            className="hs-kc-preview"
            role="dialog"
            aria-modal="true"
            aria-label="保存する写真"
            onKeyDown={(e) => {
              if (e.key === "Escape") closePreview();
              // Tab は、窓の中のボタン（1 つ）だけ
              if (e.key === "Tab") e.preventDefault();
            }}
          >
            <div className="hs-kc-preview-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
              <img src={preview} alt={`しろの写真（${wornText}）`} />
              <p>
                <span className="keep">画像を長押しして、</span>
                <span className="keep">「写真に保存」などを選んでください。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>とじる</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
