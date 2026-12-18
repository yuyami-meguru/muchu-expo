"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Sprite } from "@/components/pixel/sprites";
import { SECRET_TOTAL } from "./secret-found";
import { touchGame } from "./games-memo";
import { autoScrolling, goTo } from "./secret-later-core";
import { useDay } from "./secret-day";
import { playNote } from "./secret-sound";
import { emit, foundCount, getSaved, primeAudio, unlock, useSaved } from "./secret-store";
import { ADVENT_ITEM, CATS, ITEMS, isFresh, type Cat, type Item } from "./secret-menu-data";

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
        window.setTimeout(() => {
          touchGame(pick.href);
          goTo(pick.href.slice(1));
        }, WIN_MS + 50),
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
                  onClick={(e) => {
                    touchGame(x.href); // v0.53.0：ゲームの ページの「さいきん」
                    jumpTo(e, x.href);
                  }}
                >
                  <Sprite name={x.sprite} size={36} style={x.sprite === "bandana" ? { color: x.color } : undefined} />
                  <span className={x.label.some((w) => w.length >= 6) ? "is-long" : undefined}>
                    {x.label.map((w) => (
                      <span key={w} className="keep">
                        {w}
                      </span>
                    ))}
                  </span>
                  {isFresh(x, day) && <small className="is-new">NEW</small>}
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
