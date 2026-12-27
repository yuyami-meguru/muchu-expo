"use client";

/* お正月モードの 絵を 描く 部品と、紙ふぶき（v0.54.0。かざりだな oshogatsu-dana.tsx・パネル oshogatsu-panel.tsx で 使う） */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { drawn, type Rows } from "./oshogatsu-art";

/** 大きさは CSS で（たての 長さは 絵に あわせて きまる）。white：白い 紙の とき */
export function Pix({ rows, white = false, className }: { rows: Rows; white?: boolean; className?: string }) {
  const { w, h, paths } = drawn(rows, white);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} shapeRendering="crispEdges" className={className} aria-hidden="true">
      {paths.map((p) => (
        <path key={p.fill} fill={p.fill} d={p.d} />
      ))}
    </svg>
  );
}

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** 0〜n-1 の どれか */
export const pickInt = (n: number) => Math.floor(Math.random() * n);

type Bit = { x: number; d: number; t: number; s: number; r: number; c: string };
const FALL_N = 32;
const FALL_MS = 5200;
const makeBits = (c: readonly string[]): Bit[] => Array.from({ length: FALL_N }, (_, i) => ({ x: rnd(0, 100), d: rnd(0, 1.4), t: rnd(2.2, 3.4), s: rnd(8, 15), r: rnd(-540, 540), c: c[i % c.length] }));

/** 紙ふぶき（行事の日 secret-gyoji.css と 同じ ふりかた）。動きを へらす 人には ふらさない */
export function useFall(colors: readonly string[]): [ReactNode, () => void] {
  const [bits, setBits] = useState<Bit[] | null>(null);
  const timer = useRef(0);
  useEffect(() => {
    const t = timer;
    return () => window.clearTimeout(t.current);
  }, []);
  const start = useCallback(() => {
    if (reduced()) return;
    setBits(makeBits(colors));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setBits(null), FALL_MS);
  }, [colors]);
  const node =
    bits &&
    createPortal(
      <div className="hs-gy-fall" aria-hidden="true">
        {bits.map((b, i) => (
          <i key={i} style={{ left: `${b.x}%`, width: b.s, height: b.s, background: b.c, borderRadius: "2px", animationDelay: `${b.d}s`, animationDuration: `${b.t}s`, "--r": `${b.r}deg` } as CSSProperties} />
        ))}
      </div>,
      document.body,
    );
  return [node, start];
}

/** まとまりごとに 折る 文 */
export function Say({ parts }: { parts: readonly string[] }) {
  return parts.map((p) => (
    <span key={p} className="keep">
      {p}
    </span>
  ));
}
