"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { SECRET_TOTAL } from "./secret-found";
import { autoScrolling, goTo } from "./secret-later-core";
import { useDay } from "./secret-day";
import { playNote } from "./secret-sound";
import { emit, foundCount, getSaved, primeAudio, unlock, useSaved } from "./secret-store";

/*
 * 遊び場のメニュー（v0.34.0）。ひみつのホームの遊びが多くなったので、表紙のすぐ下に、それぞれの所へ飛べるボタンを並べる。
 * 2026-11-30 ユーザー「4 周目も足す」（AVERIX でも大事にしている「だれでもパッと使える」を、長くなったページでも）
 * v0.37.0（「7 周目も足す」）：メニューより下で、上へもどろうとした（上に動かした）ときだけ、右下に［メニュー］が出る。
 * 遊んでいるあいだ（画面を動かさない）は出ない（夢中リズムなどのボタンにかぶらないように）
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：遊びが 30 をこえたので、しぼりこみ（しろ・うごく・考える…）と、［まよったら おまかせ］
 * （遊びが くるくる変わって、1 つに決まると、そこへ飛ぶ。しぼりこみの中から。最近 決まった 4 つは出ない）
 * v0.49.0（2026-12-08 ユーザー「19 周目も足す」）：かくれたしかけ「メニューの なみ」（menuwave。hidden）。しぼりこみを、ひだりから じゅんばんに
 * （しろ → うごく → 考える → つくる → 音 → そのほか）20 秒の あいだに ぜんぶ おすと、しぼりこみが「ぜんぶ」にもどって、メニューの遊びが 8 色の なみに。
 * 動きを減らす設定の人には、知らせと、ひみつだけ。手元（next dev）だけ：window.__muchuMenuWave()
 */
// label は折り返してよい所で区切ってある（「ドット絵あわ｜せ」のように切れないように）
type Cat = "shiro" | "move" | "think" | "make" | "sound" | "else";
/** fresh：新しい遊び（その日の前の日まで、「NEW」の札。true は NEW_UNTIL まで） */
type Item = { href: string; sprite: SpriteName; label: string[]; color: string; cat: Cat; fresh?: true | string };
/** v0.45.0：新しい遊びの「NEW」を出しておく日（この日からは出さない） */
const NEW_UNTIL = "2026-12-20";
/** v0.46.0 の 4 つ */
const NEW46 = "2026-12-22";
/** v0.47.0 の 4 つ */
const NEW47 = "2026-12-22";
/** v0.48.0 の 6 つ（クレープやさん・けんだま・紙ひこうき・白紙ごま・せんろ・かるた） */
const NEW48 = "2026-12-24";
/** v0.49.0 の 6 つ（白紙だこ・はねつき・おはじき・おせちの じゅうばこ・タングラム・ねんがじょう） */
const NEW49 = "2026-12-26";
/** v0.50.0 の 6 つ（まねっこ ドレミ・もちつき・だるまおとし・ひとふで・どこかな？・ゆきだるま） */
const NEW50 = "2026-12-27";
/** v0.51.0 の 6 つ（かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケー） */
const NEW51 = "2026-12-31";
/** v0.45.0：しぼりこみ（遊びが 30 をこえたので。はじめは ぜんぶ） */
const CATS: { id: Cat | "all"; name: string }[] = [
  { id: "all", name: "ぜんぶ" },
  { id: "shiro", name: "しろ" },
  { id: "move", name: "うごく" },
  { id: "think", name: "考える" },
  { id: "make", name: "つくる" },
  { id: "sound", name: "音" },
  { id: "else", name: "そのほか" },
];
// v0.38.0：ページの並びと同じ順に（夢中カプセル → ドット絵あわせ）。夢中ジャンプ・ひみつの放送局を足した
// v0.40.0：しろのぼうけん・紙ずもう・白紙ふくわらいを、ページの並びの所に足した
// v0.41.0：まちがいさがし・夢中万博クイズ・タイムカプセルを足した
// v0.42.0：だるまさんがころんだ・白紙きりえ・夢中万博すごろくを足した
// v0.43.0：しろのおきがえ・5 びょうチャレンジ・あっちむいてホイを足した
// v0.44.0：しろのおへや・白紙リバーシ・しろの花だんを足した
// v0.45.0：しろのおでかけ・紙だまゴルフ・いろかさね・白紙ロジックを足した
// v0.46.0：しろのつりぼり・紙つみタワー・パラパラ工房・しろのなぞときを足した
// v0.47.0：ドレミ あてっこ・白紙ピンボール・白紙めいろ・しろと しりとりを足した
const ITEMS: Item[] = [
  { href: "#hs-th-h", sprite: "sparkle", label: ["白紙の", "演出"], color: "#7fd0f5", cat: "else" },
  { href: "#hs-card-h", sprite: "note", label: ["メッセージ", "カード"], color: "#ee82b4", cat: "make" },
  { href: "#hs-kc-h", sprite: "hat", label: ["しろの", "おきがえ"], color: "#ee82b4", cat: "shiro" },
  { href: "#hs-ro-h", sprite: "house", label: ["しろの", "おへや"], color: "#f39a2b", cat: "shiro" },
  { href: "#hs-od-h", sprite: "postcard", label: ["しろの", "おでかけ"], color: "#5fbe85", cat: "shiro", fresh: true },
  { href: "#hs-cr-h", sprite: "crepe", label: ["クレープ", "やさん"], color: "#ee82b4", cat: "shiro", fresh: NEW48 },
  { href: "#hs-yd-h", sprite: "yuki", label: ["しろの", "ゆきだるま"], color: "#7fd0f5", cat: "shiro", fresh: NEW50 },
  { href: "#hs-pr-h", sprite: "present", label: ["しろの", "プレゼント", "くばり"], color: "#5fbe85", cat: "shiro", fresh: NEW51 },
  { href: "#hs-fs-h", sprite: "fish", label: ["しろの", "つりぼり"], color: "#7fd0f5", cat: "shiro", fresh: NEW46 },
  { href: "#hs-band-h", sprite: "bandana", label: ["バンダナの", "楽器"], color: "#e2453c", cat: "sound" },
  { href: "#hs-st-h", sprite: "book", label: ["しろの", "ぼうけん"], color: "#7fd0f5", cat: "shiro" },
  { href: "#hs-mb-h", sprite: "guitar", label: ["オルゴール"], color: "#3b5cc4", cat: "sound" },
  { href: "#hs-rh-h", sprite: "note", label: ["夢中", "リズム"], color: "#8e7cf0", cat: "sound" },
  { href: "#hs-oa-h", sprite: "bell", label: ["ドレミ", "あてっこ"], color: "#f7d03a", cat: "sound", fresh: NEW47 },
  { href: "#hs-mn-h", sprite: "bells", label: ["まねっこ", "ドレミ"], color: "#8e7cf0", cat: "sound", fresh: NEW50 },
  { href: "#hs-mo-h", sprite: "usu", label: ["しろと", "もちつき"], color: "#f39a2b", cat: "sound", fresh: NEW50 },
  { href: "#hs-gs-h", sprite: "gassho", label: ["しろの", "がっしょう", "だん"], color: "#7fd0f5", cat: "sound", fresh: NEW51 },
  { href: "#hs-jp-h", sprite: "sneaker", label: ["夢中", "ジャンプ"], color: "#5fbe85", cat: "move" },
  { href: "#hs-mg-h", sprite: "watch", label: ["5\u00a0びょう", "チャレンジ"], color: "#f39a2b", cat: "move" },
  { href: "#hs-sm-h", sprite: "sumo", label: ["紙ずもう"], color: "#e2453c", cat: "move" },
  { href: "#hs-hy-h", sprite: "hockey", label: ["しろと", "ホッケー"], color: "#3b5cc4", cat: "move", fresh: NEW51 },
  { href: "#hs-oh-h", sprite: "ohajiki", label: ["しろと", "おはじき"], color: "#7fd0f5", cat: "move", fresh: NEW49 },
  { href: "#hs-dr-h", sprite: "daruma", label: ["だるま", "さんが", "ころんだ"], color: "#e2453c", cat: "move" },
  { href: "#hs-do-h", sprite: "otoshi", label: ["白紙", "だるまおとし"], color: "#e2453c", cat: "move", fresh: NEW50 },
  { href: "#hs-ah-h", sprite: "hand", label: ["あっち", "むいて", "ホイ"], color: "#3b5cc4", cat: "move" },
  { href: "#hs-kd-h", sprite: "kendama", label: ["紙", "けんだま"], color: "#e2453c", cat: "move", fresh: NEW48 },
  { href: "#hs-hn-h", sprite: "hane", label: ["しろと", "はねつき"], color: "#f39a2b", cat: "move", fresh: NEW49 },
  { href: "#hs-pg-h", sprite: "golf", label: ["紙だま", "ゴルフ"], color: "#5fbe85", cat: "move", fresh: true },
  { href: "#hs-tw-h", sprite: "tower", label: ["紙つみ", "タワー"], color: "#f7d03a", cat: "move", fresh: NEW46 },
  { href: "#hs-pb-h", sprite: "pinball", label: ["白紙", "ピンボール"], color: "#e2453c", cat: "move", fresh: NEW47 },
  { href: "#hs-hk-h", sprite: "plane", label: ["とべ！", "紙ひこうき"], color: "#7fd0f5", cat: "move", fresh: NEW48 },
  { href: "#hs-tk-h", sprite: "tako", label: ["白紙だこ"], color: "#e2453c", cat: "move", fresh: NEW49 },
  { href: "#hs-paint-h", sprite: "paint", label: ["キャンバス"], color: "#f39a2b", cat: "make" },
  { href: "#hs-fr-h", sprite: "camera", label: ["フォト", "フレーム"], color: "#ee82b4", cat: "make" },
  { href: "#hs-ng-h", sprite: "nenga", label: ["しろの", "ねんがじょう"], color: "#ee82b4", cat: "make", fresh: NEW49 },
  { href: "#hs-kg-h", sprite: "fude", label: ["白紙", "かきぞめ"], color: "#e2453c", cat: "make", fresh: NEW51 },
  { href: "#hs-fk-h", sprite: "fuku", label: ["ふくわらい"], color: "#f39a2b", cat: "make" },
  { href: "#hs-kr-h", sprite: "kirie", label: ["白紙", "きりえ"], color: "#7fd0f5", cat: "make" },
  { href: "#hs-og-h", sprite: "origami", label: ["白紙", "おりがみ"], color: "#ee82b4", cat: "make", fresh: NEW51 },
  { href: "#hs-pp-h", sprite: "flip", label: ["パラパラ", "工房"], color: "#e2453c", cat: "make", fresh: NEW46 },
  { href: "#hs-gm-h", sprite: "koma", label: ["白紙ごま"], color: "#8e7cf0", cat: "make", fresh: NEW48 },
  { href: "#hs-mk-h", sprite: "crown", label: ["みくじ"], color: "#f7d03a", cat: "else" },
  { href: "#hs-cp-h", sprite: "cube", label: ["夢中", "カプセル"], color: "#7fd0f5", cat: "else" },
  { href: "#hs-mt-h", sprite: "controller", label: ["ドット絵", "あわせ"], color: "#5fbe85", cat: "think" },
  { href: "#hs-ks-h", sprite: "kasane", label: ["いろ", "かさね"], color: "#ee82b4", cat: "think", fresh: true },
  { href: "#hs-mc-h", sprite: "loupe", label: ["まちがい", "さがし"], color: "#3b5cc4", cat: "think" },
  { href: "#hs-dk-h", sprite: "dokoka", label: ["どこかな？"], color: "#5fbe85", cat: "think", fresh: NEW50 },
  { href: "#hs-lg-h", sprite: "logic", label: ["白紙", "ロジック"], color: "#f39a2b", cat: "think", fresh: true },
  { href: "#hs-tn-h", sprite: "tangram", label: ["白紙", "タングラム"], color: "#5fbe85", cat: "think", fresh: NEW49 },
  { href: "#hs-mz-h", sprite: "maze", label: ["白紙", "めいろ"], color: "#5fbe85", cat: "think", fresh: NEW47 },
  { href: "#hs-hf-h", sprite: "hitofude", label: ["白紙", "ひとふで"], color: "#3b5cc4", cat: "think", fresh: NEW50 },
  { href: "#hs-sn-h", sprite: "train", label: ["白紙", "せんろ"], color: "#3b5cc4", cat: "think", fresh: NEW48 },
  { href: "#hs-ko-h", sprite: "korokoro", label: ["白紙", "ころころ"], color: "#f7d03a", cat: "think", fresh: NEW51 },
  { href: "#hs-os-h", sprite: "jubako", label: ["おせちの", "じゅうばこ"], color: "#f7d03a", cat: "think", fresh: NEW49 },
  { href: "#hs-qz-h", sprite: "quiz", label: ["夢中万博", "クイズ"], color: "#f7d03a", cat: "think" },
  { href: "#hs-sg-h", sprite: "dice", label: ["夢中万博", "すごろく"], color: "#5fbe85", cat: "think" },
  { href: "#hs-rv-h", sprite: "discs", label: ["白紙", "リバーシ"], color: "#5fbe85", cat: "think" },
  { href: "#hs-nz-h", sprite: "nazo", label: ["しろの", "なぞとき"], color: "#8e7cf0", cat: "think", fresh: NEW46 },
  { href: "#hs-sr-h", sprite: "shiri", label: ["しろと", "しりとり"], color: "#ee82b4", cat: "think", fresh: NEW47 },
  { href: "#hs-kt-h", sprite: "karuta", label: ["しろと", "かるた"], color: "#f39a2b", cat: "think", fresh: NEW48 },
  { href: "#hs-bc-h", sprite: "mic", label: ["ひみつの", "放送局"], color: "#e2453c", cat: "sound" },
  { href: "#hs-tc-h", sprite: "hourglass", label: ["タイム", "カプセル"], color: "#8e7cf0", cat: "else" },
  { href: "#hs-gd-h", sprite: "sprout", label: ["しろの", "花だん"], color: "#ee82b4", cat: "shiro" },
  { href: "#hs-nb-h", sprite: "trophy", label: ["ひみつの", "ノート"], color: "#8e7cf0", cat: "else" },
];
/** 12 月のあいだだけ、いちばん前に出す（v0.38.0） */
const ADVENT_ITEM: Item = { href: "#hs-ad-h", sprite: "tree", label: ["12\u00a0月の", "まど"], color: "#5fbe85", cat: "else" };

/**
 * その所までなめらかに動かす（アドレスに # を足さない）。v0.35.0 の見直し：素の # のリンクだと、そのあと別のページへ行って
 * 「戻る」と、画面が古いまま残った（Next のルーターが、# の移動でできた履歴を受け取れない）。
 * v0.37.0：きょうのおねがい・夢中カプセルからも使う
 */
export function jumpTo(e: ReactMouseEvent<HTMLAnchorElement>, href: string) {
  const id = href.slice(1);
  if (!document.getElementById(id)) return;
  e.preventDefault();
  goTo(id);
}

/** 右下の［メニュー］が、上へ動かすのをやめてから消えるまで */
const FAB_MS = 3500;

/** おまかせ：何回 変わるか・決まってから飛ぶまで・続けて出さない数 */
const SPINS = 17;
const WIN_MS = 1100;
const RECENT = 4;
const randInt = (n: number) => Math.floor(Math.random() * n);
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const stamp = () => performance.now();
/** v0.49.0：メニューの なみ（しぼりこみを この順に） */
const WAVE_ORDER: readonly Cat[] = ["shiro", "move", "think", "make", "sound", "else"];
const WAVE_WITHIN_MS = 20_000;
const WAVE_MS = 2600;

export function SecretMenu({ advent = false }: { advent?: boolean }) {
  const items = advent ? [ADVENT_ITEM, ...ITEMS] : ITEMS;
  const [cat, setCat] = useState<Cat | "all">("all");
  /** v0.49.0：メニューの なみ（押した しぼりこみの順と時刻・なみの番号） */
  const presses = useRef<{ id: Cat | "all"; t: number }[]>([]);
  const [wave, setWave] = useState(0);
  const waveT = useRef(0);
  const shown = cat === "all" ? items : items.filter((x) => x.cat === cat);
  /** おまかせ：いま光っている遊びと、決まったか */
  const [spin, setSpin] = useState<{ item: Item; won: boolean } | null>(null);
  const spinT = useRef<number[]>([]);
  const recent = useRef<string[]>([]);
  useEffect(() => {
    const list = spinT.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  const roulette = () => {
    if (spin) return;
    primeAudio();
    const sound = getSaved().sound;
    // ノートは遊びではないので、おまかせには入れない
    const all = shown.filter((x) => x.href !== "#hs-nb-h");
    const fresh = all.filter((x) => !recent.current.includes(x.href));
    const from = fresh.length ? fresh : all;
    const pick = from[randInt(from.length)];
    recent.current = [...recent.current, pick.href].slice(-Math.min(RECENT, all.length - 1));
    const win = () => {
      setSpin({ item: pick, won: true });
      if (sound) [0, 4, 7, 12].forEach((n, i) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, i * 0.08));
      spinT.current.push(
        window.setTimeout(() => setSpin(null), WIN_MS),
        // 札が消えて、下がつまってから飛ぶ
        window.setTimeout(() => goTo(pick.href.slice(1)), WIN_MS + 50),
      );
    };
    spinT.current = [];
    if (reduced()) {
      win();
      return;
    }
    const at = all.indexOf(pick);
    let t = 0;
    for (let k = SPINS; k >= 1; k--) {
      const item = all[(((at - k) % all.length) + all.length) % all.length];
      spinT.current.push(
        window.setTimeout(() => {
          setSpin({ item, won: false });
          if (sound) playNote({ n: (SPINS - k) % 8, kind: "chip", v: 0.18 });
        }, t),
      );
      t += 50 + Math.round(((SPINS - k) / SPINS) ** 2 * 190);
    }
    spinT.current.push(window.setTimeout(win, t));
  };
  // v0.49.0：メニューの なみ
  const startWave = () => {
    setCat("all");
    emit({ type: "toast", title: "メニューが なみうった！", sub: "しぼりこみを ぜんぶ、じゅんばんに おしました", color: "#7fd0f5" });
    unlock("menuwave");
    if (getSaved().sound) [0, 2, 4, 5, 7, 9, 11, 12].forEach((n, i) => playNote({ n, kind: "bell", v: 0.3 }, undefined, undefined, i * 0.09));
    if (reduced()) return;
    setWave((w) => w + 1);
    window.clearTimeout(waveT.current);
    waveT.current = window.setTimeout(() => setWave(0), WAVE_MS);
  };
  const pickCat = (id: Cat | "all") => {
    setCat(id);
    const now = stamp();
    const list = [...presses.current, { id, t: now }].slice(-WAVE_ORDER.length);
    presses.current = list;
    if (list.length === WAVE_ORDER.length && list.every((p, i) => p.id === WAVE_ORDER[i]) && now - list[0].t <= WAVE_WITHIN_MS) {
      presses.current = [];
      startWave();
    }
  };
  useEffect(() => {
    const t = waveT;
    return () => window.clearTimeout(t.current);
  }, []);
  // 手元（next dev）だけ：すぐに なみを起こす口（毎回の描画で、いまの startWave に付け直す）
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __muchuMenuWave?: () => void };
    w.__muchuMenuWave = startWave;
    return () => {
      delete w.__muchuMenuWave;
    };
  });
  const saved = useSaved();
  const day = useDay();
  const n = foundCount(saved);
  const nav = useRef<HTMLElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const [fab, setFab] = useState(false);

  // メニューより下で、上へ動かしたときだけ出す（下へ動かす・メニューが見える・しばらく動かさない、で消える）
  useEffect(() => {
    const el = nav.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let below = false;
    let lastY = window.scrollY;
    const PRESS = "button, a, input, select, textarea, canvas, [role='button'], [role='grid'], [role='slider'], [tabindex]:not([tabindex='-1'])";
    const covers = () => {
      const b = fabRef.current;
      if (!b) return false;
      const r = b.getBoundingClientRect();
      // 出たときの場所（かくれているあいだは 16px 下にずらしてある）
      const y = r.top + r.height / 2 - 16;
      return [r.left + 6, r.left + r.width / 2, r.right - 6].some((x) =>
        document.elementsFromPoint(x, y).some((el) => el !== b && !b.contains(el) && !!el.closest("main") && !!el.closest(PRESS)),
      );
    };
    let hideT = 0;
    const hideLater = () => {
      window.clearTimeout(hideT);
      hideT = window.setTimeout(function check() {
        // 指・マウスが乗っている、キーボードで選んでいるあいだは消さない
        const b = fabRef.current;
        if (b && (b.matches(":hover") || document.activeElement === b)) {
          hideT = window.setTimeout(check, 1000);
          return;
        }
        setFab(false);
      }, FAB_MS);
    };
    const io = new IntersectionObserver(([en]) => {
      below = !en.isIntersecting && en.boundingClientRect.top < 0;
      if (!below) setFab(false);
    });
    io.observe(el);
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      if (Math.abs(dy) < 8) return;
      lastY = y;
      if (dy < 0 && below) {
        // v0.49.0：段取りが自分で動かしたとき（メニューから飛んだあとの位置合わせなど）は、人が上へ動かしたのではないので出さない
        if (autoScrolling()) return;
        // v0.46.0：出る所の下に、遊びのボタンや絵（押せる物）があれば出さない（小さいスマホで［おとす］などに かぶらないように）。
        // v0.49.0：出ている途中で、押せる物が下に来たときも消す
        if (covers()) {
          window.clearTimeout(hideT);
          setFab(false);
          return;
        }
        setFab(true);
        hideLater();
      } else if (dy > 0) {
        window.clearTimeout(hideT);
        setFab(false);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(hideT);
    };
  }, []);

  const back = () => {
    goTo("hs-menu-t");
    setFab(false);
  };

  return (
    <>
      <nav ref={nav} className="hs-menu" aria-labelledby="hs-menu-t">
        <div className="hm-wrap">
          <div className="hs-menu-top">
            <p id="hs-menu-t" className="hs-menu-t">
              遊び場のメニュー
            </p>
            <button type="button" className="hs-menu-dice" aria-disabled={spin !== null} onClick={roulette}>
              <Sprite name="dice" size={26} />
              <span>
                <span className="keep">まよったら</span> <span className="keep">おまかせ</span>
              </span>
            </button>
          </div>
          <div className="hs-menu-cats" role="group" aria-label="遊びの しぼりこみ">
            {CATS.map((c) => (
              <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => pickCat(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          {spin && (
            <p className={spin.won ? "hs-menu-slot is-won" : "hs-menu-slot"} aria-hidden="true">
              <Sprite name={spin.item.sprite} size={34} style={spin.item.sprite === "bandana" ? { color: spin.item.color } : undefined} />
              <span>
                <b>{spin.item.label.join("")}</b>
                {spin.won && <span className="keep">に きまり！</span>}
              </span>
            </p>
          )}
          <p className="sr-only" role="status">
            {spin?.won ? `${spin.item.label.join("")}に きまり！` : ""}
          </p>
          <ul key={wave} className={wave ? "hs-menu-list is-wave" : "hs-menu-list"}>
            {shown.map((x, i) => (
              <li key={x.href}>
                <a
                  href={x.href}
                  className={spin?.item.href === x.href ? (spin.won ? "is-won" : "is-hot") : undefined}
                  style={{ "--c": x.color, "--i": i } as CSSProperties}
                  onClick={(e) => jumpTo(e, x.href)}
                >
                  <Sprite name={x.sprite} size={36} style={x.sprite === "bandana" ? { color: x.color } : undefined} />
                  <span>
                    {x.label.map((w) => (
                      <span key={w} className="keep">
                        {w}
                      </span>
                    ))}
                  </span>
                  {x.fresh && day !== "" && day < (x.fresh === true ? NEW_UNTIL : x.fresh) && <small className="is-new">NEW</small>}
                  {x.href === "#hs-nb-h" && n > 0 && <small>{`${n} / ${SECRET_TOTAL}`}</small>}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </nav>
      {/* 見えていないときは inert（押せない・読み上げない・Tab で止まらない） */}
      <button ref={fabRef} type="button" className={fab ? "hs-fab is-on" : "hs-fab"} inert={!fab} onClick={back}>
        <Sprite name="sparkle" size={22} />
        メニュー
      </button>
    </>
  );
}
