/*
 * パラパラ工房（secret-parapara.tsx）の、うごく GIF（GIF89a）を作る小さな道具。v0.46.0。npm の部品は使わない。
 * - 絵は色の番号（パレットの何番め）のならび。色は 16 色まで（白紙＋くろ＋8 色で 10 色）
 * - くりかえし（NETSCAPE2.0）・1 まいずつの時間（1/100 秒）。2 まいめからは、前とちがう所（四角）だけを入れる（前の絵は消さない＝disposal 1）
 * - 絵の中身は LZW で ちぢめる（GIF の決まりどおり。12 ビットまで。いっぱいになったら、はじめから）
 * 確かめ：.work/agent-parapara/gif-test.mjs（小さな読み手で、もとの番号にもどるか）
 */

/** 色の番号のならびを、GIF の LZW で ちぢめる（omggif と同じ手順） */
export function lzw(data: Uint8Array, min: number): Uint8Array<ArrayBuffer> {
  const clear = 1 << min;
  const eoi = clear + 1;
  const out: number[] = [];
  const dict = new Int16Array(4096 << min);
  let [size, next, acc, bits] = [min + 1, eoi + 1, 0, 0];
  const put = (code: number) => {
    acc |= code << bits;
    bits += size;
    for (; bits >= 8; bits -= 8, acc >>>= 8) out.push(acc & 255);
  };
  put(clear);
  let prev = data[0] ?? 0;
  for (let i = 1; i < data.length; i++) {
    const k = data[i];
    const key = (prev << min) | k;
    if (dict[key]) {
      prev = dict[key];
      continue;
    }
    put(prev);
    if (next === 4096) {
      put(clear);
      dict.fill(0);
      [size, next] = [min + 1, eoi + 1];
    } else {
      if (next >= 1 << size) size++;
      dict[key] = next++;
    }
    prev = k;
  }
  put(prev);
  put(eoi);
  if (bits > 0) out.push(acc & 255);
  return Uint8Array.from(out);
}

export type GifFrame = { px: Uint8Array; delay: number };

/**
 * うごく GIF を作る。w × h の絵（px は色の番号）を順に。palette は 0xRRGGBB（16 色まで）。delay は 1/100 秒。
 * くりかえしは ずっと（loop 0）
 */
export function encodeGif(w: number, h: number, palette: readonly number[], frames: readonly GifFrame[]): Uint8Array<ArrayBuffer> {
  const b: number[] = [];
  const u16 = (v: number) => b.push(v & 255, (v >> 8) & 255);
  const text = (s: string) => b.push(...[...s].map((c) => c.charCodeAt(0)));
  // 色の数は 2 の べき（はじめの 2 以上）
  let depth = 1;
  while (1 << depth < palette.length) depth++;
  const min = Math.max(2, depth);
  text("GIF89a");
  u16(w);
  u16(h);
  b.push(0x80 | ((depth - 1) << 4) | (depth - 1), 0, 0);
  for (let i = 0; i < 1 << depth; i++) {
    const c = palette[i] ?? 0;
    b.push((c >> 16) & 255, (c >> 8) & 255, c & 255);
  }
  // くりかえし（ずっと）
  b.push(0x21, 0xff, 11);
  text("NETSCAPE2.0");
  b.push(3, 1, 0, 0, 0);
  frames.forEach((f, n) => {
    // 前の絵とちがう所の四角（はじめの 1 まいは、ぜんぶ）
    let [x0, y0, x1, y1] = [0, 0, w - 1, h - 1];
    const prev = n ? frames[n - 1].px : null;
    if (prev) {
      [x0, y0, x1, y1] = [w, h, -1, -1];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (f.px[y * w + x] !== prev[y * w + x]) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      // まったく同じ：1 マスだけ（時間を入れるため）
      if (x1 < 0) [x0, y0, x1, y1] = [0, 0, 0, 0];
    }
    const [rw, rh] = [x1 - x0 + 1, y1 - y0 + 1];
    const sub = new Uint8Array(rw * rh);
    for (let y = 0; y < rh; y++) sub.set(f.px.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + rw), y * rw);
    // 時間と、前の絵を消さない（disposal 1）
    b.push(0x21, 0xf9, 4, 0x04);
    u16(Math.max(2, Math.round(f.delay)));
    b.push(0, 0, 0x2c);
    [x0, y0, rw, rh].forEach(u16);
    b.push(0, min);
    const z = lzw(sub, min);
    for (let i = 0; i < z.length; i += 255) {
      const part = z.subarray(i, i + 255);
      b.push(part.length, ...part);
    }
    b.push(0);
  });
  b.push(0x3b);
  return Uint8Array.from(b);
}
