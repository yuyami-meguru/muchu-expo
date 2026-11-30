"use client";

import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { SECRET_TOTAL } from "./secret-found";
import { foundCount, useSaved } from "./secret-store";

/*
 * 遊び場のメニュー（v0.34.0）。ひみつのホームの遊びが多くなったので、表紙のすぐ下に、それぞれの所へ飛べるボタンを並べる。
 * 2026-11-30 ユーザー「4 周目も足す」（AVERIX でも大事にしている「だれでもパッと使える」を、長くなったページでも）
 */
// label は折り返してよい所で区切ってある（「ドット絵あわ｜せ」のように切れないように）
const ITEMS: { href: string; sprite: SpriteName; label: string[]; color: string }[] = [
  { href: "#hs-th-h", sprite: "sparkle", label: ["白紙の", "演出"], color: "#7fd0f5" },
  { href: "#hs-card-h", sprite: "note", label: ["メッセージ", "カード"], color: "#ee82b4" },
  { href: "#hs-band-h", sprite: "bandana", label: ["バンダナの", "楽器"], color: "#e2453c" },
  { href: "#hs-mb-h", sprite: "guitar", label: ["オルゴール"], color: "#3b5cc4" },
  { href: "#hs-rh-h", sprite: "note", label: ["夢中", "リズム"], color: "#8e7cf0" },
  { href: "#hs-paint-h", sprite: "paint", label: ["キャンバス"], color: "#f39a2b" },
  { href: "#hs-mk-h", sprite: "crown", label: ["みくじ"], color: "#f7d03a" },
  { href: "#hs-mt-h", sprite: "controller", label: ["ドット絵", "あわせ"], color: "#5fbe85" },
  { href: "#hs-cp-h", sprite: "cube", label: ["夢中", "カプセル"], color: "#7fd0f5" },
  { href: "#hs-nb-h", sprite: "trophy", label: ["ひみつの", "ノート"], color: "#8e7cf0" },
];

/**
 * その所までなめらかに動かす（アドレスに # を足さない）。v0.35.0 の見直し：素の # のリンクだと、そのあと別のページへ行って
 * 「戻る」と、画面が古いまま残った（Next のルーターが、# の移動でできた履歴を受け取れない）
 */
function go(e: ReactMouseEvent<HTMLAnchorElement>, href: string) {
  const el = document.getElementById(href.slice(1));
  if (!el) return;
  e.preventDefault();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  // 読み上げ・キーボードの人のため、見出しに移る（見出しは押せるものではないので、tabindex を一時的に）
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

export function SecretMenu() {
  const saved = useSaved();
  const n = foundCount(saved);
  return (
    <nav className="hs-menu" aria-label="遊び場のメニュー">
      <div className="hm-wrap">
        <p className="hs-menu-t">遊び場のメニュー</p>
        <ul className="hs-menu-list">
          {ITEMS.map((x) => (
            <li key={x.href}>
              <a href={x.href} style={{ "--c": x.color } as CSSProperties} onClick={(e) => go(e, x.href)}>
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
  );
}
