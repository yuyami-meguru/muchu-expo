"use client";

/*
 * v0.42.0（2026-12-02 ユーザー「12 周目も足す」＝「進めていいよ」）：白紙のぬりえ。
 * ひみつのホームを印刷すると（印刷の画面を開くと）、長いページの代わりに「数字の色でぬる、ドット絵のぬりえ」が 1 まい出る。
 * - 画面には出さない（印刷のときだけ。secret-nurie.css）。ひみつを全部見つけた人は、次の紙に認定証も出る（secret-cert.css のまま）
 * - 印刷の画面を開いたら、ひみつ「白紙のぬりえ」（nurie。hidden）
 * - 絵は 31 × 26 マス：黒いマスは刷ってある、数字のマスはその色でぬる、何もないマスは白のまま。
 *   しろのバンダナは「★ すきな色」（同じ白から、それぞれの色へ）。上は 8 色の旗、下は草と花・音符・星
 * - 印刷にしか使わないので、読みこんだあと（画面の側）で描く（サーバーの HTML を重くしない）。
 *   マスは色ごとに 1 本の線、数字は 1 行に 1 つの text（字ごとの x を並べる）にまとめて、部品の数を少なく
 */
import { useEffect, useSyncExternalStore } from "react";
import { unlock } from "./secret-store";
import "../secret-nurie.css";

/** 絵（1 文字 1 マス）。k＝黒（刷ってある）、1〜8＝その番号の色、*＝すきな色、.＝白のまま。旗をつるすひもは、いちばん上に線で描く */
const ROWS = [
  "111.222.333.444.555.666.777.888",
  "111.222.333.444.555.666.777.888",
  ".1...2...3...4...5...6...7...8.",
  "...............................",
  "............................3..",
  "...........kkkkkkkkk.......333.",
  "..77.......k........k.......3..",
  "..7.7......k.........k.........",
  "..7......kkkkkkkkkkkkkk........",
  "777.....k*************k.....66.",
  "777....k**k***********k.....6.6",
  ".......k*k.k..........k.....6..",
  "...5....k..k.....k..k.k...666..",
  "..555......k.....k..k.k...666..",
  "...5.......k....8....8k........",
  "...........k......kk..k.....1..",
  "..8.......kk..........kk...131.",
  ".838.......k..........k.....1..",
  "..8..2.....k..........k..6..4..",
  "..4.232....kkkkkkkkkkkk.636.4..",
  "..4..2.......k....k......6..4..",
  "..4..4.......k....k......4..4..",
  "4444444444444444444444444444444",
  "4444444444444444444444444444444",
] as const;

/** 色の見本（バンダナの 8 色。ドレミファソラシドの順） */
const KEYS = [
  { n: "1", name: "あか", c: "#e2453c" },
  { n: "2", name: "オレンジ", c: "#f39a2b" },
  { n: "3", name: "きいろ", c: "#f7d03a" },
  { n: "4", name: "みどり", c: "#5fbe85" },
  { n: "5", name: "みずいろ", c: "#7fd0f5" },
  { n: "6", name: "あお", c: "#3b5cc4" },
  { n: "7", name: "むらさき", c: "#8e7cf0" },
  { n: "8", name: "ピンク", c: "#ee82b4" },
] as const;

/** 1 マスの大きさ（SVG の中の単位） */
const CELL = 10;
const GW = ROWS[0].length;
const GH = ROWS.length;

type Built = { ink: string; grid: string; nums: { y: number; xs: string; text: string }[] };
let built: Built | null = null;
/** 絵を SVG の線と字に組み立てる（はじめの 1 回だけ） */
function build(): Built {
  if (built) return built;
  let ink = "";
  let grid = "";
  const nums: Built["nums"] = [];
  ROWS.forEach((row, y) => {
    const xs: number[] = [];
    let text = "";
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c === "k") ink += `M${x * CELL} ${y * CELL}h${CELL}v${CELL}h-${CELL}z`;
      else if (c !== ".") {
        grid += `M${x * CELL} ${y * CELL}h${CELL}v${CELL}h-${CELL}z`;
        xs.push(x * CELL + CELL / 2);
        text += c === "*" ? "★" : c;
      }
    }
    if (xs.length) nums.push({ y: y * CELL + CELL * 0.7, xs: xs.join(" "), text });
  });
  built = { ink, grid, nums };
  return built;
}

const noSub = () => () => {};
/** 画面の側で読みこんだあとだけ true（サーバーの HTML には入れない） */
const useClient = () =>
  useSyncExternalStore(
    noSub,
    () => true,
    () => false,
  );

export function SecretNurie() {
  const client = useClient();

  // 印刷の画面を開いたら、ひみつ（ブラウザによって beforeprint か、印刷の見た目への切りかえのどちらかが来る）
  useEffect(() => {
    const hit = () => unlock("nurie");
    const mq = window.matchMedia("print");
    const onMq = (e: MediaQueryListEvent) => {
      if (e.matches) hit();
    };
    window.addEventListener("beforeprint", hit);
    mq.addEventListener?.("change", onMq);
    return () => {
      window.removeEventListener("beforeprint", hit);
      mq.removeEventListener?.("change", onMq);
    };
  }, []);

  if (!client) return null;
  const { ink, grid, nums } = build();
  return (
    <div className="hs-nurie" aria-hidden="true">
      <p className="hs-nurie-h">しろの ドット絵ぬりえ</p>
      <p className="hs-nurie-s">
        <span className="keep">数字の色で ぬると、</span>
        <span className="keep">絵が出てきます。</span>
        <span className="keep">★ は、すきな色で。</span>
      </p>
      <svg className="hs-nurie-pic" viewBox={`-2 -5 ${GW * CELL + 4} ${GH * CELL + 7}`} role="presentation">
        <path d={`M-2 -1.2H${GW * CELL + 2}`} stroke="#1f2547" strokeWidth={2.4} />
        <path d={grid} fill="#fff" stroke="#9aa3b8" strokeWidth={0.7} />
        <path d={ink} fill="#1f2547" />
        <g className="hs-nurie-num" textAnchor="middle">
          {nums.map((r) => (
            <text key={r.y} x={r.xs} y={r.y}>
              {r.text}
            </text>
          ))}
        </g>
      </svg>
      <ul className="hs-nurie-key">
        {KEYS.map((k) => (
          <li key={k.n}>
            <i style={{ background: k.c }} />
            <b>{k.n}</b>
            {k.name}
          </li>
        ))}
        <li>
          <i className="is-any" />
          <b>★</b>
          すきな色
        </li>
      </ul>
      <p className="hs-nurie-day">
        ぬった日<span>がつ</span>
        <span>にち</span>
      </p>
      <p className="hs-nurie-foot">
        <span className="keep">同じ白から、それぞれの色へ。</span>
        <span className="keep">エンカレ夢中万博（2026.11.28）</span>
        <span className="keep">ひみつのホーム</span>
      </p>
    </div>
  );
}
