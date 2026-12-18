/*
 * 演出の中身（絵を描くプログラム）を、使うときに読みこむ（はじめのページを軽くするため、演出ごとに分けてある）
 */
import type { PatternId } from "./meta";
import type { MakeScene } from "./types";

const LOADERS: Record<PatternId, () => Promise<{ make: MakeScene }>> = {
  nijimi: () => import("./nijimi"),
  sumi: () => import("./sumi"),
  shibori: () => import("./shibori"),
  fubuki: () => import("./fubuki"),
  dot: () => import("./dot"),
  gosen: () => import("./gosen"),
  page: () => import("./page"),
  shabon: () => import("./shabon"),
  arigato: () => import("./arigato"),
  // v0.39.0：おまけの演出
  yuki: () => import("./yuki"),
  hanabi: () => import("./hanabi"),
  // v0.40.0：おまけの演出
  hikouki: () => import("./hikouki"),
  parapara: () => import("./parapara"),
  // v0.41.0：おまけの演出
  fusen: () => import("./fusen"),
  kusha: () => import("./kusha"),
  // v0.42.0：おまけの演出
  shoji: () => import("./shoji"),
  kakizome: () => import("./kakizome"),
  // v0.43.0：おまけの演出
  kazaguruma: () => import("./kazaguruma"),
  makimono: () => import("./makimono"),
  // v0.44.0：おまけの演出
  orizuru: () => import("./orizuru"),
  ehon: () => import("./ehon"),
  // v0.45.0：おまけの演出
  mangekyo: () => import("./mangekyo"),
  domino: () => import("./domino"),
  // v0.46.0：おまけの演出
  scratch: () => import("./scratch"),
  jigsaw: () => import("./jigsaw"),
  // v0.47.0：おまけの演出
  aburidashi: () => import("./aburidashi"),
  kagee: () => import("./kagee"),
  // v0.48.0：おまけの演出
  kamishibai: () => import("./kamishibai"),
  glass: () => import("./glass"),
  // v0.49.0：おまけの演出
  sunae: () => import("./sunae"),
  shishimai: () => import("./shishimai"),
  // v0.50.0：おまけの演出
  karakuri: () => import("./karakuri"),
  hinode: () => import("./hinode"),
  // v0.51.0：おまけの演出
  tree: () => import("./tree"),
  chochin: () => import("./chochin"),
  // v0.52.0：おまけの演出
  hitsuji: () => import("./hitsuji"),
  hatsuyume: () => import("./hatsuyume"),
  // v0.53.0：おまけの演出
  popcorn: () => import("./popcorn"),
  shishu: () => import("./shishu"),
};

const cache = new Map<PatternId, Promise<MakeScene>>();

/** 演出の作り方を読みこむ（2 回目からは読みこみ済みのものを返す。失敗したら次にもう一度読む） */
export function loadPattern(id: PatternId): Promise<MakeScene> {
  let p = cache.get(id);
  if (!p) {
    p = LOADERS[id]().then((m) => m.make);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}
