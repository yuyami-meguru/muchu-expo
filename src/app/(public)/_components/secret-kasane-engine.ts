/*
 * いろかさね（secret-kasane.tsx）の 決まり。画面のことは なにも知らない（node からも 読みこめる。確かめ：.work/agent-kasane/）
 * 盤は 4 × 4＝16 マス（左上から 右へ 0〜15）。マスの数は、0＝空き・1＝白・2＝赤 … 9＝ピンク・10＝にじいろ
 */

export type Cells = readonly number[];
/** すべらせる ほう：0 左・1 上・2 右・3 下 */
export type Dir = 0 | 1 | 2 | 3;
export const DIRS: readonly Dir[] = [0, 1, 2, 3];
export const [GREEN, PINK, RAINBOW] = [5, 9, 10];

/** その色の、紙の まい数（白 1・赤 2・オレンジ 4 … にじいろ 512） */
export const sheetsOf = (v: number) => 2 ** (v - 1);
/** 同じ色を 2 まい かさねると、何色になるか。にじいろと にじいろは、光が かさなって 白に もどる */
export const nextOf = (v: number) => (v >= RAINBOW ? 1 : v + 1);

/** dir の ほうの かべから、line 列目の k 番目のマス */
const cellAt = (dir: Dir, line: number, k: number) => {
  const j = dir < 2 ? k : 3 - k;
  return dir % 2 ? j * 4 + line : line * 4 + j;
};

export type Slide = {
  /** すべったあとの盤（新しい紙は まだ 無い） */
  cells: number[];
  /** どの紙が どこへ（動かない紙も） */
  steps: { from: number; to: number }[];
  /** かさなって できた紙（マス・色） */
  made: { at: number; v: number }[];
  /** かさねた まい数 */
  gain: number;
  /** 1 まいでも 動いた */
  moved: boolean;
};

/** dir へ ぜんぶ すべらせる。かさなるのは、行く先の かべに近い 2 まいから。かさなったばかりの紙は、その回は もう かさならない */
export function slide(cells: Cells, dir: Dir): Slide {
  const out: Slide = { cells: Array<number>(16).fill(0), steps: [], made: [], gain: 0, moved: false };
  for (let line = 0; line < 4; line++) {
    let put = 0;
    let fresh = false;
    for (let k = 0; k < 4; k++) {
      const from = cellAt(dir, line, k);
      const v = cells[from];
      if (!v) continue;
      const last = put > 0 ? cellAt(dir, line, put - 1) : -1;
      const hit: boolean = fresh && out.cells[last] === v;
      const to = hit ? last : cellAt(dir, line, put++);
      out.cells[to] = hit ? nextOf(v) : v;
      out.steps.push({ from, to });
      if (hit) {
        out.made.push({ at: to, v: nextOf(v) });
        out.gain += sheetsOf(v) * 2;
      }
      fresh = !hit;
      if (from !== to) out.moved = true;
    }
  }
  return out;
}

/** 空いているマス */
export const emptyOf = (cells: Cells) => cells.flatMap((v, i) => (v ? [] : [i]));

/** 新しい紙（白 90%・赤 10%）を、空いているマスのどれかに。rnd は 0 以上 1 未満 */
export function spawn(cells: Cells, rnd: () => number): { at: number; v: number } | null {
  const free = emptyOf(cells);
  return free.length ? { at: free[Math.floor(rnd() * free.length)], v: rnd() < 0.9 ? 1 : 2 } : null;
}

/** どこかへ すべらせられるか（空きがあるか、となりに同じ色がある） */
export const canMove = (cells: Cells) => cells.some((v, i) => !v || (i % 4 < 3 && cells[i + 1] === v) || (i < 12 && cells[i + 4] === v));

/** はじめの盤（2 まい） */
export function deal(rnd: () => number): number[] {
  const cells = Array<number>(16).fill(0);
  for (let k = 0; k < 2; k++) {
    const x = spawn(cells, rnd);
    if (x) cells[x.at] = x.v;
  }
  return cells;
}
