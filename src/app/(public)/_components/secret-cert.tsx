"use client";

/*
 * 認定証（ひみつのノートの中。ひみつを ぜんぶ見つけた人だけがもらえる）。
 * 2026-11-30 ユーザー「7 周目も足す」（「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加を」の続き）。
 * - ぜんぶ見つける前：鍵のかかった認定証の影と「あと N こ」（サーバーで描くときと、画面が動き出す前は 0 こ見つけた形）
 * - ぜんぶ見つけたら：ドット絵の認定証（8 色のふち・「夢中万博マスター」・ぜんぶ見つけた日・ひみつの数だけの星・発行はエンカレ祭実行委員会）。
 *   名前は入れない（だれの端末でも同じ認定証。人の名前はのせない）
 * - はじめて画面に出たときだけ、紙ふぶきが降る（動きを減らす設定では降らない）。
 *   降らせたことは、この端末に「ぜんぶ見つけた時刻」で残す（ノートを白紙にもどして、また ぜんぶ見つけたら、もう一度降る）
 * - ［画像で保存する］同じ認定証をキャンバスに描いて PNG にする。保存の流れは、白紙のキャンバスの［絵を保存する］と同じ
 *   （スマホは共有の画面 → だめなら大きく見せて長押し。パソコンはファイルで保存）
 * - 印刷すると、ノートの中で認定証だけが紙に出る（ボタンは出さない。secret-cert.css）
 * - 確かめる用（開発中だけ）：アドレスに ?hsCert=1 を付けると、見つけた数にかかわらず認定証を出す（記録には何も書かない）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from "react";
import { Pixels, Sprite, SPRITES } from "@/components/pixel/sprites";
import { SECRETS, SECRET_TOTAL } from "./secret-found";
import { audioReady, playNote } from "./secret-sound";
import { foundCount, getSaved, primeAudio, useSaved, type Saved } from "./secret-store";
import "../secret-cert.css";

/** 白いバンダナの 8 色（ドレミファソラシド。ノートの来た日のスタンプと同じ順） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const NAVY = "#1f2547";
const PAPER = "#fbfaf6";
const GOLD = "#f7d03a";
const SEAL = "#cf3b2f";
const DATE_INK = "#4c3ec9";

const FILE = "muchu-master-ninteisho.png";
const MASTER = "夢中万博マスター";
const EVENT_NAME = "エンカレ夢中万博";
const EVENT_DAY = "2026.11.28";
const ISSUER = "エンカレ祭実行委員会";
const SEAL_CHARS = ["夢", "中", "万", "博"];
/** 本文（画面と画像で同じことば。画像はこの 3 行で折る。画面は、入りきらないときだけ、まとまりごとに折る） */
const BODY: readonly (readonly string[])[] = [
  ["あなたは、", "ひみつのホームの"],
  [`ひみつを ぜんぶ（${SECRET_TOTAL} こ）`, "見つけました。"],
  ["その夢中を、", "ここに たたえます。"],
];
/** 星の列の数（33 こなら 11 こ × 3 段。ひみつが増えても 3 段） */
const COLS = Math.ceil(SECRET_TOTAL / 3);
/** 紙ふぶきを降らせたしるし（ぜんぶ見つけた時刻を入れる。記録 muchu-secret とは別の所） */
const CERT_KEY = "muchu-secret-cert";
const DEV = process.env.NODE_ENV !== "production";

/** 星（k＝紺のふち、c＝その星の色） */
const STAR = [
  ".....k.....",
  "....kck....",
  "....kck....",
  "kkkkccckkkk",
  "kccccccccck",
  ".kccccccck.",
  "..kccccck..",
  "..kcckcck..",
  ".kcck.kcck.",
  ".kkk...kkk.",
] as const;

/** 南京錠（c＝ふち。画面の文字の色なので、明るい画面でも暗い画面でも見える） */
const LOCK = [
  "...ccccc...",
  "..cc...cc..",
  "..c.....c..",
  "..c.....c..",
  "ccccccccccc",
  "cyyyyyyyyyc",
  "cyyykkkyyyc",
  "cyyykkkyyyc",
  "cyyyykyyyyc",
  "cyyyykyyyyc",
  "cyyyyyyyyyc",
  "ccccccccccc",
] as const;

/* ───── 時刻・記録 ───── */

/** 月/日（その端末の日づけ） */
const md = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
/** 読み上げ用の「11月30日」 */
const mdLong = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};
/** いまのノートのひみつのうち、いちばん後に見つけた時刻（＝ぜんぶそろった時刻。無ければ 0） */
const lastFound = (s: Saved) => SECRETS.reduce((m, x) => Math.max(m, s.found[x.id] ?? 0), 0);

function wasCelebrated(at: number) {
  try {
    return window.localStorage.getItem(CERT_KEY) === String(at);
  } catch {
    return false;
  }
}
function markCelebrated(at: number) {
  try {
    window.localStorage.setItem(CERT_KEY, String(at));
  } catch {
    /* 残せないブラウザでは、開くたびに降る（こまらない） */
  }
}

const noop = () => () => {};
/** 開発中だけ：?hsCert=1 なら認定証を出す（サーバーと、画面が動き出す前は false） */
const readDevCert = () => DEV && new URLSearchParams(window.location.search).get("hsCert") === "1";
const useDevCert = () => useSyncExternalStore(noop, readDevCert, () => false);
/** きょうの 0 時（開発中の ?hsCert=1 で、1 つも見つけていないときの日づけの代わり。サーバーでは 0） */
const dayStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const useToday = () => useSyncExternalStore(noop, dayStart, () => 0);

/* ───── 紙ふぶき ───── */

type Piece = { x: number; w: number; h: number; c: number; d: number; t: number; sx: number; rot: number };
function makePieces(n = 64): Piece[] {
  return Array.from({ length: n }, (_, k) => {
    const w = 6 + Math.floor(Math.random() * 5);
    return {
      x: Math.random() * 100,
      w,
      h: Math.random() < 0.5 ? w : Math.round(w * 1.6),
      c: k % 8,
      d: Math.floor(Math.random() * 1300),
      t: 2200 + Math.floor(Math.random() * 1400),
      sx: Math.round((Math.random() - 0.5) * 70),
      rot: Math.round((Math.random() - 0.5) * 900),
    };
  });
}

/** お祝いの音（音を出す設定で、音の用意ができているときだけ。ドミソド） */
function fanfare() {
  if (!getSaved().sound || !audioReady()) return;
  [0, 4, 7, 12].forEach((n, k) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, k * 0.12));
}

/* ───── 画像（キャンバス）に描く ───── */

/** ドット絵の色（sprites.tsx の PAL と同じ色。c はその都度の色） */
const PAL: Record<string, string> = { k: NAVY, w: "#ffffff", y: GOLD, r: "#e2453c", b: "#3b5cc4", o: "#f39a2b", O: "#c76a12", l: "#c9d3e6", m: "#8a93ab" };

function drawRows(x: CanvasRenderingContext2D, rows: readonly string[], left: number, top: number, cell: number, cur = NAVY) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      const col = ch === "c" ? cur : PAL[ch];
      if (ch === "." || !col) continue;
      x.fillStyle = col;
      x.fillRect(left + i * cell, top + j * cell, cell, cell);
    }
  });
}

/** 角を 1 段けずった四角（ドットの枠） */
function stepRect(x: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, s: number) {
  x.beginPath();
  x.moveTo(l + s, t);
  x.lineTo(r - s, t);
  x.lineTo(r - s, t + s);
  x.lineTo(r, t + s);
  x.lineTo(r, b - s);
  x.lineTo(r - s, b - s);
  x.lineTo(r - s, b);
  x.lineTo(l + s, b);
  x.lineTo(l + s, b - s);
  x.lineTo(l, b - s);
  x.lineTo(l, t + s);
  x.lineTo(l + s, t + s);
  x.closePath();
}

/**
 * 認定証を 1200 × 1696（A4 とほぼ同じ形）の PNG にする。font はドットの字（画面の見出しの font-family）。
 * 日本語の字は、何十ものファイルに分かれている → 描く字を渡して、その字のファイルだけ読みこむ。1.5 秒待っても来なければ、ふつうの字で描く
 */
async function drawCert(font: string, date: string): Promise<Blob | null> {
  const W = 1200;
  const H = 1696;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  if (!x) return null;
  const words = ["認定証", MASTER, ...BODY.flat(), "ぜんぶ見つけた日", date, EVENT_NAME, EVENT_DAY, ISSUER, ...SEAL_CHARS].join("");
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, words), new Promise((ok) => setTimeout(ok, 1500))]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const f = (size: number) => `${size}px ${font}`;
  const cx = W / 2;
  x.textAlign = "center";
  x.textBaseline = "middle";

  // 地（パンフの水色）
  x.fillStyle = "#bfe4fb";
  x.fillRect(0, 0, W, H);

  // 枠：外の紺の線（10）→ 8 色のタイル（30）→ 内の紺の線（10）→ 紙。下にドットの影（16）
  const L = 50;
  const T = 50;
  const R = W - 50;
  const B = H - 50 - 16;
  x.fillStyle = NAVY;
  stepRect(x, L, T + 16, R, B + 16, 10);
  x.fill();
  stepRect(x, L, T, R, B, 10);
  x.fill();
  const TILE = 30;
  const i0 = L + 10;
  const j0 = T + 10;
  for (let j = 0; j0 + j * TILE < B - 10; j++) {
    for (let i = 0; i0 + i * TILE < R - 10; i++) {
      x.fillStyle = DYES[(i + j) % 8];
      x.fillRect(i0 + i * TILE, j0 + j * TILE, TILE, TILE);
    }
  }
  x.fillStyle = NAVY;
  x.fillRect(L + 40, T + 40, R - L - 80, B - T - 80);
  x.fillStyle = PAPER;
  x.fillRect(L + 50, T + 50, R - L - 100, B - T - 100);

  // 王冠
  const crown = SPRITES.crown;
  drawRows(x, crown, cx - (crown[0].length * 8) / 2, 172, 8);

  // 「認定証」（1 字ずつ間をあけて。金色の影）
  const tSize = 144;
  const gap = 40;
  const tW = 3 * tSize + 2 * gap;
  const ty = 332;
  x.font = f(tSize);
  ["認", "定", "証"].forEach((ch, k) => {
    const px = cx - tW / 2 + tSize / 2 + k * (tSize + gap);
    x.fillStyle = GOLD;
    x.fillText(ch, px + 9, ty + 9);
    x.fillStyle = NAVY;
    x.fillText(ch, px, ty);
  });
  // きらきら（題字の左右）
  const sp = SPRITES.sparkle;
  drawRows(x, sp, cx - tW / 2 - 48 - 54, ty - 27, 6);
  drawRows(x, sp, cx + tW / 2 + 48, ty - 27, 6);

  // リボン「夢中万博マスター」（はしを切りこんだ金色の帯。下にドットの影）
  const rSize = 80;
  x.font = f(rSize);
  const rw = x.measureText(MASTER).width + 180;
  const ry = 500;
  const rh = 124;
  const ribbon = (dy: number) => {
    const l = cx - rw / 2;
    const r = cx + rw / 2;
    const t = ry - rh / 2 + dy;
    const b = ry + rh / 2 + dy;
    x.beginPath();
    x.moveTo(l, t);
    x.lineTo(r, t);
    x.lineTo(r - 40, (t + b) / 2);
    x.lineTo(r, b);
    x.lineTo(l, b);
    x.lineTo(l + 40, (t + b) / 2);
    x.closePath();
  };
  x.fillStyle = NAVY;
  ribbon(14);
  x.fill();
  x.fillStyle = GOLD;
  ribbon(0);
  x.fill();
  x.fillStyle = NAVY;
  x.fillRect(cx - rw / 2 + 20, ry - rh / 2, rw - 40, 8);
  x.fillRect(cx - rw / 2 + 20, ry + rh / 2 - 8, rw - 40, 8);
  x.fillText(MASTER, cx, ry + 2);

  // 本文
  x.font = f(48);
  BODY.forEach((line, k) => x.fillText(line.join(""), cx, 664 + k * 74));

  // 星（ひみつの数だけ。8 色。最後の段が短いときは、まん中にそろえる）
  const cell = 6;
  const sw = STAR[0].length * cell;
  const sh = STAR.length * cell;
  const gx = 18;
  const gy = 18;
  for (let k = 0; k < SECRET_TOTAL; k++) {
    const col = k % COLS;
    const row = Math.floor(k / COLS);
    const inRow = Math.min(COLS, SECRET_TOTAL - row * COLS);
    const left = cx - (inRow * sw + (inRow - 1) * gx) / 2 + col * (sw + gx);
    drawRows(x, STAR, left, 870 + row * (sh + gy), cell, DYES[k % 8]);
  }

  // ぜんぶ見つけた日
  const dy = 1172;
  const k1 = "ぜんぶ見つけた日";
  x.font = f(48);
  const w1 = x.measureText(k1).width;
  x.font = f(96);
  const w2 = x.measureText(date).width;
  const dl = cx - (w1 + 36 + w2) / 2;
  x.textAlign = "left";
  x.font = f(48);
  x.fillStyle = NAVY;
  x.fillText(k1, dl, dy + 8);
  x.font = f(96);
  x.fillStyle = DATE_INK;
  x.fillText(date, dl + w1 + 36, dy);
  x.textAlign = "center";

  // 点線
  x.fillStyle = NAVY;
  for (let px = 230; px < 970; px += 28) x.fillRect(px, 1262, 16, 6);

  // 行事の名前と、発行（エンカレ祭実行委員会）＋はんこ
  x.font = f(48);
  x.fillText(`${EVENT_NAME} ${EVENT_DAY}`, cx, 1340);
  x.font = f(64);
  const iw = x.measureText(ISSUER).width;
  const S = 150;
  const il = cx - (iw + 40 + S) / 2;
  const iy = 1450;
  x.textAlign = "left";
  x.fillText(ISSUER, il, iy);
  x.textAlign = "center";
  x.save();
  x.translate(il + iw + 40 + S / 2, iy);
  x.rotate((-6 * Math.PI) / 180);
  x.globalAlpha = 0.92;
  x.strokeStyle = SEAL;
  x.lineWidth = 10;
  x.strokeRect(-S / 2 + 5, -S / 2 + 5, S - 10, S - 10);
  x.fillStyle = SEAL;
  x.font = f(52);
  SEAL_CHARS.forEach((ch, k) => x.fillText(ch, (k % 2 ? 1 : -1) * 31, (k < 2 ? -1 : 1) * 31 + 2));
  x.restore();

  return new Promise<Blob | null>((ok) => c.toBlob((b) => ok(b), "image/png"));
}

/* ───── 画面 ───── */

export function SecretCert() {
  const saved = useSaved();
  const dev = useDevCert();
  const n = foundCount(saved);
  if (n < SECRET_TOTAL && !dev) return <CertLock left={SECRET_TOTAL - n} />;
  return <CertDone at={lastFound(saved)} dev={dev} />;
}

/** ぜんぶ見つける前：鍵のかかった認定証の影と、あと何こ */
function CertLock({ left }: { left: number }) {
  return (
    <div className="hs-cert hs-cert--lock">
      <div className="hs-cert-ghost" aria-hidden="true">
        <Pixels rows={LOCK} size={33} />
      </div>
      <div className="hs-cert-lock-in">
        <p className="hs-cert-lock-k">ひみつの認定証</p>
        <p className="hs-cert-lock-t">
          <span className="keep">{`ひみつを ぜんぶ（${SECRET_TOTAL} こ）`}</span>
          <span className="keep">見つけると、</span>
          <span className="keep">{`『${MASTER}』の`}</span>
          <span className="keep">認定証が</span>
          <span className="keep">もらえます。</span>
        </p>
        <p className="hs-cert-left">
          あと <b>{left}</b> こ
        </p>
      </div>
    </div>
  );
}

/** ぜんぶ見つけた：認定証と［画像で保存する］ */
function CertDone({ at, dev }: { at: number; dev: boolean }) {
  const today = useToday();
  const when = at || today;
  const date = when ? md(when) : "";
  const headRef = useRef<HTMLHeadingElement>(null);
  const paperRef = useRef<HTMLElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [party, setParty] = useState<Piece[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState("");
  /** スマホで、共有から保存できなかったときに見せる画像（長押しで保存してもらう） */
  const [preview, setPreview] = useState<string | null>(null);

  // はじめて画面に出たとき（認定証の上の端が、画面の下から 3 割より上に来たとき）だけ、紙ふぶき
  useEffect(() => {
    const el = paperRef.current;
    if (!el || !when) return;
    if (!dev && wasCelebrated(when)) return;
    let timer = 0;
    const io = new IntersectionObserver(
      (list) => {
        if (!list.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (!dev) markCelebrated(when);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const ps = makePieces();
        setParty(ps);
        fanfare();
        const end = Math.max(...ps.map((p) => p.d + p.t)) + 300;
        timer = window.setTimeout(() => setParty(null), Math.max(end, 2800));
      },
      { rootMargin: "0px 0px -30% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [when, dev]);

  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const closePreview = () => {
    setPreview(null);
    btnRef.current?.focus();
  };
  const onDialogKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") closePreview();
  };

  const save = async () => {
    if (saving || !date) return;
    primeAudio();
    setSaving(true);
    setSaid("");
    try {
      const font = headRef.current ? getComputedStyle(headRef.current).fontFamily : "sans-serif";
      const blob = await drawCert(font, date);
      if (!blob) throw new Error("no image");
      // スマホ（さわる画面）は、写真に残せるように「共有」から（iPhone の「画像を保存」）。できなければ、ファイルとして保存
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `${MASTER}の認定証` });
          setSaid("認定証を、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      // スマホ（とくに LINE などのアプリの中のブラウザ）は、ファイルの保存が何も起きないことがある → 画像を大きく見せて、長押しで保存してもらう
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        setSaid("認定証の画像を出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // 保存が始まるまで少し待ってから、URL を片付ける
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (getSaved().sound) [0, 7, 12].forEach((n, k) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, k * 0.08));
      setSaid(`認定証を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="hs-cert hs-cert--done">
      <div className="hs-cert-stage">
        <article ref={paperRef} className={party ? "hs-cert-paper is-party" : "hs-cert-paper"} aria-labelledby="hs-cert-h">
          <div className="hs-cert-frame">
            <div className="hs-cert-band">
              <div className="hs-cert-in">
                <Sprite name="crown" size={52} className="hs-cert-crown" />
                <h3 id="hs-cert-h" ref={headRef} className="hs-cert-h">
                  <Sprite name="sparkle" size={27} />
                  <span>認定証</span>
                  <Sprite name="sparkle" size={27} />
                </h3>
                <p className="hs-cert-name">
                  <span>{MASTER}</span>
                </p>
                <p className="hs-cert-body">
                  {BODY.map((line) => (
                    <span key={line.join("")} className="hs-cert-l">
                      {line.map((w) => (
                        <span key={w} className="keep">
                          {w}
                        </span>
                      ))}
                    </span>
                  ))}
                </p>
                <div className="hs-cert-stars" role="img" aria-label={`見つけたひみつの星 ${SECRET_TOTAL} こ`} style={{ "--cols": COLS } as CSSProperties}>
                  {SECRETS.map((s, i) => (
                    <Pixels key={s.id} rows={STAR} size={22} style={{ color: DYES[i % 8], "--i": i } as CSSProperties} />
                  ))}
                </div>
                <p className="hs-cert-date">
                  <span className="hs-cert-date-k">ぜんぶ見つけた日</span>
                  <b aria-hidden="true">{date}</b>
                  <span className="sr-only">{when ? mdLong(when) : ""}</span>
                </p>
                <div className="hs-cert-hr" aria-hidden="true" />
                <p className="hs-cert-ev">
                  <span className="keep">{EVENT_NAME}</span>{" "}
                  <span className="keep" aria-hidden="true">
                    {EVENT_DAY}
                  </span>
                  <span className="sr-only">2026年11月28日</span>
                </p>
                <p className="hs-cert-by">
                  <span>{ISSUER}</span>
                  <span className="hs-cert-seal" aria-hidden="true">
                    {SEAL_CHARS.map((ch) => (
                      <i key={ch}>{ch}</i>
                    ))}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </article>
        {party && (
          <div className="hs-cert-confetti" aria-hidden="true">
            {party.map((p, k) => (
              <i
                key={k}
                style={
                  {
                    left: `${p.x}%`,
                    width: p.w,
                    height: p.h,
                    background: DYES[p.c],
                    animationDelay: `${p.d}ms`,
                    animationDuration: `${p.t}ms`,
                    "--sx": `${p.sx}px`,
                    "--rot": `${p.rot}deg`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        )}
      </div>
      <div className="hs-cert-bar">
        <button ref={btnRef} type="button" className="hm-btn hm-btn--main" onClick={save} aria-busy={saving}>
          画像で保存する
        </button>
      </div>
      <p className="hs-cert-said" aria-live="polite">
        {said}
      </p>
      {preview && (
        <div className="hs-cert-preview" role="dialog" aria-modal="true" aria-label="保存する認定証の画像" onKeyDown={onDialogKey}>
          <div className="hs-cert-preview-in">
            {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
            <img src={preview} alt={`${MASTER}の認定証`} />
            <p>
              <span className="keep">画像を長押しして、</span>
              <span className="keep">「写真に保存」などを選んでください。</span>
            </p>
            <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>
              とじる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
