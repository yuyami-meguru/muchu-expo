"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { SECRET_TOTAL } from "./secret-found";
import { foundCount, useSaved } from "./secret-store";

/*
 * 遊び場のメニュー（v0.34.0）。ひみつのホームの遊びが多くなったので、表紙のすぐ下に、それぞれの所へ飛べるボタンを並べる。
 * 2026-11-30 ユーザー「4 周目も足す」（AVERIX でも大事にしている「だれでもパッと使える」を、長くなったページでも）
 * v0.37.0（「7 周目も足す」）：メニューより下で、上へもどろうとした（上に動かした）ときだけ、右下に［メニュー］が出る。
 * 遊んでいるあいだ（画面を動かさない）は出ない（夢中リズムなどのボタンにかぶらないように）
 */
// label は折り返してよい所で区切ってある（「ドット絵あわ｜せ」のように切れないように）
type Item = { href: string; sprite: SpriteName; label: string[]; color: string };
// v0.38.0：ページの並びと同じ順に（夢中カプセル → ドット絵あわせ）。夢中ジャンプ・ひみつの放送局を足した
// v0.40.0：しろのぼうけん・紙ずもう・白紙ふくわらいを、ページの並びの所に足した
// v0.41.0：まちがいさがし・夢中万博クイズ・タイムカプセルを足した
// v0.42.0：だるまさんがころんだ・白紙きりえ・夢中万博すごろくを足した
// v0.43.0：しろのおきがえ・5 びょうチャレンジ・あっちむいてホイを足した
// v0.44.0：しろのおへや・白紙リバーシ・しろの花だんを足した
const ITEMS: Item[] = [
  { href: "#hs-th-h", sprite: "sparkle", label: ["白紙の", "演出"], color: "#7fd0f5" },
  { href: "#hs-card-h", sprite: "note", label: ["メッセージ", "カード"], color: "#ee82b4" },
  { href: "#hs-kc-h", sprite: "hat", label: ["しろの", "おきがえ"], color: "#ee82b4" },
  { href: "#hs-ro-h", sprite: "house", label: ["しろの", "おへや"], color: "#f39a2b" },
  { href: "#hs-band-h", sprite: "bandana", label: ["バンダナの", "楽器"], color: "#e2453c" },
  { href: "#hs-st-h", sprite: "book", label: ["しろの", "ぼうけん"], color: "#7fd0f5" },
  { href: "#hs-mb-h", sprite: "guitar", label: ["オルゴール"], color: "#3b5cc4" },
  { href: "#hs-rh-h", sprite: "note", label: ["夢中", "リズム"], color: "#8e7cf0" },
  { href: "#hs-jp-h", sprite: "sneaker", label: ["夢中", "ジャンプ"], color: "#5fbe85" },
  { href: "#hs-mg-h", sprite: "watch", label: ["5\u00a0びょう", "チャレンジ"], color: "#f39a2b" },
  { href: "#hs-sm-h", sprite: "sumo", label: ["紙ずもう"], color: "#e2453c" },
  { href: "#hs-dr-h", sprite: "daruma", label: ["だるま", "さんが", "ころんだ"], color: "#e2453c" },
  { href: "#hs-ah-h", sprite: "hand", label: ["あっち", "むいて", "ホイ"], color: "#3b5cc4" },
  { href: "#hs-paint-h", sprite: "paint", label: ["キャンバス"], color: "#f39a2b" },
  { href: "#hs-fr-h", sprite: "camera", label: ["フォト", "フレーム"], color: "#ee82b4" },
  { href: "#hs-fk-h", sprite: "fuku", label: ["ふくわらい"], color: "#f39a2b" },
  { href: "#hs-kr-h", sprite: "kirie", label: ["白紙", "きりえ"], color: "#7fd0f5" },
  { href: "#hs-mk-h", sprite: "crown", label: ["みくじ"], color: "#f7d03a" },
  { href: "#hs-cp-h", sprite: "cube", label: ["夢中", "カプセル"], color: "#7fd0f5" },
  { href: "#hs-mt-h", sprite: "controller", label: ["ドット絵", "あわせ"], color: "#5fbe85" },
  { href: "#hs-mc-h", sprite: "loupe", label: ["まちがい", "さがし"], color: "#3b5cc4" },
  { href: "#hs-qz-h", sprite: "quiz", label: ["夢中万博", "クイズ"], color: "#f7d03a" },
  { href: "#hs-sg-h", sprite: "dice", label: ["夢中万博", "すごろく"], color: "#5fbe85" },
  { href: "#hs-rv-h", sprite: "discs", label: ["白紙", "リバーシ"], color: "#5fbe85" },
  { href: "#hs-bc-h", sprite: "mic", label: ["ひみつの", "放送局"], color: "#e2453c" },
  { href: "#hs-tc-h", sprite: "hourglass", label: ["タイム", "カプセル"], color: "#8e7cf0" },
  { href: "#hs-gd-h", sprite: "sprout", label: ["しろの", "花だん"], color: "#ee82b4" },
  { href: "#hs-nb-h", sprite: "trophy", label: ["ひみつの", "ノート"], color: "#8e7cf0" },
];
/** 12 月のあいだだけ、いちばん前に出す（v0.38.0） */
const ADVENT_ITEM: Item = { href: "#hs-ad-h", sprite: "tree", label: ["12 月の", "まど"], color: "#5fbe85" };

/** その所へ動かして、読み上げ・キーボードの人のために、そこへ移る（見出しは押せるものではないので、tabindex を一時的に） */
function scrollToEl(el: HTMLElement) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/**
 * その所までなめらかに動かす（アドレスに # を足さない）。v0.35.0 の見直し：素の # のリンクだと、そのあと別のページへ行って
 * 「戻る」と、画面が古いまま残った（Next のルーターが、# の移動でできた履歴を受け取れない）。
 * v0.37.0：きょうのおねがい・夢中カプセルからも使う
 */
export function jumpTo(e: ReactMouseEvent<HTMLAnchorElement>, href: string) {
  const el = document.getElementById(href.slice(1));
  if (!el) return;
  e.preventDefault();
  scrollToEl(el);
}

/** 右下の［メニュー］が、上へ動かすのをやめてから消えるまで */
const FAB_MS = 3500;

export function SecretMenu({ advent = false }: { advent?: boolean }) {
  const items = advent ? [ADVENT_ITEM, ...ITEMS] : ITEMS;
  const saved = useSaved();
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
    const t = document.getElementById("hs-menu-t");
    if (t) scrollToEl(t);
    setFab(false);
  };

  return (
    <>
      <nav ref={nav} className="hs-menu" aria-labelledby="hs-menu-t">
        <div className="hm-wrap">
          <p id="hs-menu-t" className="hs-menu-t">
            遊び場のメニュー
          </p>
          <ul className="hs-menu-list">
            {items.map((x) => (
              <li key={x.href}>
                <a href={x.href} style={{ "--c": x.color } as CSSProperties} onClick={(e) => jumpTo(e, x.href)}>
                  <Sprite name={x.sprite} size={36} style={x.sprite === "bandana" ? { color: x.color } : undefined} />
                  <span>
                    {x.label.map((w) => (
                      <span key={w} className="keep">
                        {w}
                      </span>
                    ))}
                  </span>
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
