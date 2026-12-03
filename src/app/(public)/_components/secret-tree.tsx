"use client";

/*
 * v0.44.0（2026-12-03 ユーザー「14 周目も足す」）：みんなの木（みんなの数の章の中。secret-together.tsx から使う）。
 * みんなの数（演出・しずく・バンダナの音・みくじの合計）を、そだった木の絵にする。書きこみは増えない（今ある合計を読むだけ）。
 * - みんなの遊びをためた「点」＝ 演出 ×4・みくじ ×4・バンダナの音 ÷4・しずく ÷20。段は STEPS。段が上がるほど、木が大きく、葉が色とりどりに
 * - 絵は決まったマスのならび（同じ段なら、同じ絵）。読みこむ前・読めないときは、ちいさな芽の絵
 */
import { useMemo } from "react";

type Counts = { plays: number; drops: number; notes: number; mikuji: number };
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
/** 段の点（次の段まで：STEPS[段]） */
const STEPS = [0, 100, 300, 700, 1200, 2000, 3500, 6000, 10000, 20000, 40000];
const W = 40;
const H = 36;

const pointsOf = (t: Counts) => Math.floor(t.plays * 4 + t.mikuji * 4 + t.notes / 4 + t.drops / 20);
/** 0〜10 の段と、次の段までの割合（0〜1） */
function levelOf(p: number) {
  let lv = 0;
  for (let i = 0; i < STEPS.length; i++) if (p >= STEPS[i]) lv = i;
  const next = STEPS[Math.min(lv + 1, STEPS.length - 1)];
  const base = STEPS[lv];
  const rate = lv >= STEPS.length - 1 ? 1 : Math.max(0, Math.min(1, (p - base) / (next - base)));
  return { lv, rate };
}
/** 同じ所ならいつも同じ数（0〜999） */
function hash(x: number, y: number, s: number) {
  let h = Math.imul(x * 73856093 + y * 19349663 + s * 83492791, 2654435761) >>> 0;
  h ^= h >>> 15;
  return (Math.imul(h, 2246822507) >>> 0) % 1000;
}

type Cell = { x: number; y: number; c: string };
/** 木のマス（段ごとに決まる） */
function cells(level: number): Cell[] {
  const out: Cell[] = [];
  const push = (x: number, y: number, c: string) => {
    if (x >= 0 && x < W && y >= 0 && y < H) out.push({ x, y, c });
  };
  const cx = W / 2 - 0.5;
  // 地面
  for (let x = 4; x < W - 4; x++) push(x, H - 2, (x * 7) % 5 === 0 ? "#2f8f57" : "#5fbe85");
  for (let x = 2; x < W - 2; x++) push(x, H - 1, "#5fbe85");
  // 幹：根もとが太い。高さは段で変わる
  const trunkTop = Math.max(8, Math.round(H - 4 - (5 + level * 1.4)));
  for (let y = trunkTop; y < H - 2; y++) {
    const grow = (y - trunkTop) / Math.max(1, H - 2 - trunkTop);
    const half = 0.8 + grow * 1.3 + (y > H - 5 ? 0.8 : 0);
    for (let x = Math.ceil(cx - half); x <= Math.floor(cx + half); x++) push(x, y, (x + y) % 4 === 0 ? "#8a5a22" : "#c99a52");
  }
  // 葉：だ円の中のマス（上ほど大きい）。色つきの葉は段が上がるほど多い
  const rx = 3.2 + level * 1.15;
  const ry = 2.8 + level * 0.8;
  const cy = trunkTop - ry * 0.55;
  const colored = 120 + level * 55; // 1000 のうち
  for (let y = 0; y < H - 2; y++) {
    for (let x = 0; x < W; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      const wob = (hash(x, y, 3) % 100) / 400;
      if (d + wob > 1) continue;
      const r = hash(x, y, 1);
      if (r < 120 && d > 0.45) continue; // すきま（ふちほど少し）
      const c = hash(x, y, 2) < colored && level > 0 ? DYES[hash(x, y, 5) % 8] : hash(x, y, 7) < 330 ? "#2f8f57" : "#5fbe85";
      push(x, y, c);
    }
  }
  // 実：段 3・5・7・9 で 1 つずつ。星の形
  const fruits: [number, number][] = [
    [-4, 0.1],
    [4, 0.2],
    [-1, -0.4],
    [1.6, 0.6],
  ];
  for (let i = 0; i < Math.min(fruits.length, Math.floor((level - 1) / 2)); i++) {
    const [dx, dyf] = fruits[i];
    const fx = Math.round(cx + dx);
    const fy = Math.round(cy + ry * dyf);
    const col = DYES[(i * 3 + 1) % 8];
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) push(fx + a, fy + b, "#1f2547");
    push(fx, fy, col);
    push(fx, fy - 0, col);
  }
  return out;
}

/** 合計から、色ごとの線と、絵の上の切り口（木の大きさに合わせて、空のあまりを切る）を作る（同じ色はまとめる） */
function pictureOf(level: number) {
  const by = new Map<string, string>();
  const grid = new Map<string, string>(); // あとに置いたマスが勝つ
  for (const c of cells(level)) grid.set(`${c.x},${c.y}`, c.c);
  let top = H;
  for (const [key, color] of grid) {
    const [x, y] = key.split(",").map(Number);
    if (y < top) top = y;
    by.set(color, `${by.get(color) ?? ""}M${x} ${y}h1v1h-1z`);
  }
  return { paths: [...by], top: Math.max(0, top - 3) };
}

export function EveryoneTree({ total }: { total: Counts | null | undefined }) {
  const pts = total ? pointsOf(total) : 0;
  const { lv, rate } = levelOf(pts);
  const shown = total ? lv : 0;
  const { paths, top } = useMemo(() => pictureOf(shown), [shown]);
  const pct = Math.round(rate * 100);
  return (
    <div className="hs-tree" role="group" aria-label="みんなの木">
      <svg viewBox={`0 ${top} ${W} ${H - top}`} className="hs-tree-pic" shapeRendering="crispEdges" role="img" aria-label={total ? `みんなの木：レベル ${lv}` : "みんなの木（読みこみ中）"}>
        {paths.map(([c, d]) => (
          <path key={c} fill={c} d={d} />
        ))}
      </svg>
      <p className="hs-tree-t">
        <b>みんなの木</b>
        <span className="keep">みんなの遊びが、</span>
        <span className="keep">葉になって そだちます。</span>
      </p>
      {total && (
        <div className="hs-tree-bar" role="img" aria-label={lv >= STEPS.length - 1 ? "いちばん大きく そだちました" : `つぎの段まで ${pct}%`}>
          <i style={{ width: `${lv >= STEPS.length - 1 ? 100 : pct}%` }} />
        </div>
      )}
      <p className="hs-tree-n">
        {total ? (
          <>
            <span className="keep">{`いまは レベル ${lv}`}</span>
            {lv < STEPS.length - 1 ? <span className="keep">{`（つぎまで あと ${100 - pct}%）`}</span> : <span className="keep">（いちばん大きい木です）</span>}
          </>
        ) : (
          <span>…</span>
        )}
      </p>
    </div>
  );
}
