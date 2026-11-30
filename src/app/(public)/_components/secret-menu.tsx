"use client";

import type { CSSProperties } from "react";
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
  { href: "#hs-paint-h", sprite: "paint", label: ["キャンバス"], color: "#f39a2b" },
  { href: "#hs-mk-h", sprite: "crown", label: ["みくじ"], color: "#f7d03a" },
  { href: "#hs-mt-h", sprite: "controller", label: ["ドット絵", "あわせ"], color: "#5fbe85" },
  { href: "#hs-nb-h", sprite: "trophy", label: ["ひみつの", "ノート"], color: "#8e7cf0" },
];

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
              <a href={x.href} style={{ "--c": x.color } as CSSProperties}>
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
