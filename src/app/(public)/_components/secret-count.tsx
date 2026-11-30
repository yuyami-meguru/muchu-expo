"use client";

import { useEffect, useRef } from "react";

/*
 * 数が 0 から数え上がる（ひみつのホームの「あの日のきろく」。見えたときに 1 回）。
 * HTML には初めから本当の数が入っている（JavaScript が動かなくても・読み上げでも同じ数）。動きを減らす設定では数え上げない
 */
export function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || to <= 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const start = performance.now();
        const step = (now: number) => {
          const p = Math.min(1, (now - start) / ms);
          const v = Math.round(to * (1 - (1 - p) ** 3));
          el.textContent = String(v);
          if (p < 1) raf = requestAnimationFrame(step);
          else {
            el.textContent = String(to);
            el.classList.add("is-pop");
          }
        };
        raf = requestAnimationFrame(step);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = String(to);
    };
  }, [to, ms]);
  return (
    <b ref={ref} className="hs-count">
      {to}
    </b>
  );
}
