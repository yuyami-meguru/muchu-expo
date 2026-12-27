"use client";

import { type CSSProperties } from "react";
import { Sprite, type SpriteName } from "@/components/pixel/sprites";
import { useDay } from "./secret-day";
import { jumpTo } from "./secret-menu";
import { missionsOf, useSaved, type MissionKind } from "./secret-store";
import "../secret-mission.css";

/*
 * きょうのおねがい（v0.37.0）。2026-11-30 ユーザー「7 周目も足す」
 * 毎日（その端末の日づけで）ちがう 3 つの小さなおねがい。数えるのは、それぞれの遊び（secret-store.ts の track）。
 * 3 つともかなえると、ひみつ「きょうのおねがい」と、夢中カプセルがその日だけ +1 回
 */

const LOOK: Record<MissionKind, { sprite: SpriteName; color: string }> = {
  mikuji: { sprite: "crown", color: "#f7d03a" },
  capsule: { sprite: "cube", color: "#7fd0f5" },
  notes: { sprite: "bandana", color: "#e2453c" },
  drops: { sprite: "paint", color: "#f39a2b" },
  plays: { sprite: "sparkle", color: "#7fd0f5" },
  rhythm: { sprite: "note", color: "#8e7cf0" },
  match: { sprite: "controller", color: "#5fbe85" },
  box: { sprite: "guitar", color: "#3b5cc4" },
  copy: { sprite: "bandana", color: "#ee82b4" },
  jam: { sprite: "note", color: "#ee82b4" },
  sky: { sprite: "sparkle", color: "#f39a2b" },
  toys: { sprite: "ball", color: "#5fbe85" },
  // v0.38.0
  jump: { sprite: "sneaker", color: "#5fbe85" },
  radio: { sprite: "mic", color: "#e2453c" },
  advent: { sprite: "tree", color: "#5fbe85" },
  // v0.39.0
  hide: { sprite: "shiro", color: "#7fd0f5" },
  // v0.40.0
  sumo: { sprite: "sumo", color: "#e2453c" },
  story: { sprite: "book", color: "#7fd0f5" },
  fuku: { sprite: "fuku", color: "#f39a2b" },
  // v0.41.0
  quiz: { sprite: "quiz", color: "#f7d03a" },
  machigai: { sprite: "loupe", color: "#3b5cc4" },
  // v0.42.0
  daruma: { sprite: "daruma", color: "#e2453c" },
  kirie: { sprite: "kirie", color: "#7fd0f5" },
  sugoroku: { sprite: "dice", color: "#5fbe85" },
  // v0.43.0
  closet: { sprite: "hat", color: "#ee82b4" },
  micro: { sprite: "watch", color: "#f39a2b" },
  hoi: { sprite: "hand", color: "#3b5cc4" },
  // v0.44.0
  reversi: { sprite: "discs", color: "#5fbe85" },
  room: { sprite: "house", color: "#f39a2b" },
  garden: { sprite: "sprout", color: "#ee82b4" },
  // v0.45.0
  odekake: { sprite: "postcard", color: "#5fbe85" },
  golf: { sprite: "golf", color: "#5fbe85" },
  kasane: { sprite: "kasane", color: "#ee82b4" },
  logic: { sprite: "logic", color: "#f39a2b" },
  // v0.46.0
  tsuri: { sprite: "fish", color: "#7fd0f5" },
  tower: { sprite: "tower", color: "#f7d03a" },
  anime: { sprite: "flip", color: "#e2453c" },
  nazo: { sprite: "nazo", color: "#8e7cf0" },
  // v0.47.0
  oto: { sprite: "bell", color: "#f7d03a" },
  pinball: { sprite: "pinball", color: "#e2453c" },
  meiro: { sprite: "maze", color: "#5fbe85" },
  shiritori: { sprite: "shiri", color: "#ee82b4" },
  // v0.48.0
  crepe: { sprite: "crepe", color: "#ee82b4" },
  kendama: { sprite: "kendama", color: "#e2453c" },
  hikouki: { sprite: "plane", color: "#7fd0f5" },
  koma: { sprite: "koma", color: "#8e7cf0" },
  senro: { sprite: "train", color: "#3b5cc4" },
  karuta: { sprite: "karuta", color: "#f39a2b" },
  // v0.49.0
  tako: { sprite: "tako", color: "#e2453c" },
  hane: { sprite: "hane", color: "#f39a2b" },
  ohajiki: { sprite: "ohajiki", color: "#7fd0f5" },
  osechi: { sprite: "jubako", color: "#f7d03a" },
  tangram: { sprite: "tangram", color: "#5fbe85" },
  nenga: { sprite: "nenga", color: "#ee82b4" },
  // v0.50.0
  manekko: { sprite: "bells", color: "#8e7cf0" },
  mochi: { sprite: "usu", color: "#f39a2b" },
  otoshi: { sprite: "otoshi", color: "#e2453c" },
  hitofude: { sprite: "hitofude", color: "#3b5cc4" },
  dokoka: { sprite: "dokoka", color: "#5fbe85" },
  yukidaruma: { sprite: "yuki", color: "#7fd0f5" },
  // v0.51.0
  kakizome: { sprite: "fude", color: "#e2453c" },
  origami: { sprite: "origami", color: "#ee82b4" },
  present: { sprite: "present", color: "#5fbe85" },
  korokoro: { sprite: "korokoro", color: "#f7d03a" },
  gassho: { sprite: "gassho", color: "#7fd0f5" },
  hockey: { sprite: "hockey", color: "#3b5cc4" },
  // v0.52.0
  osouji: { sprite: "houki", color: "#5fbe85" },
  skate: { sprite: "iceskate", color: "#7fd0f5" },
  koppu: { sprite: "koppu", color: "#3b5cc4" },
  taketombo: { sprite: "taketombo", color: "#f39a2b" },
  hanko: { sprite: "hanko", color: "#e2453c" },
  dango: { sprite: "dango", color: "#ee82b4" },
  // v0.53.0
  unten: { sprite: "densha", color: "#3b5cc4" },
  mogura: { sprite: "mogura", color: "#f39a2b" },
  mangekyo: { sprite: "mangekyo", color: "#8e7cf0" },
  kagee: { sprite: "kagee", color: "#f7d03a" },
  neko: { sprite: "neko", color: "#7fd0f5" },
  tejina: { sprite: "tejina", color: "#ee82b4" },
  joya: { sprite: "kane", color: "#5fbe85" },
  hatsumode: { sprite: "torii", color: "#e2453c" },
};

/** 日づけの道具は secret-day.ts（v0.45.0 で分けた。ほかの章は、ここからも読める） */
export { useDay };

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
/** "2026-12-01" → "12/1（火）" */
function dayLabel(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return `${m}/${d}（${WEEK[new Date(y, m - 1, d).getDay()]}）`;
}

export function SecretMission() {
  const day = useDay();
  return (
    <section className="hm-sec hs-ms" aria-labelledby="hs-ms-h">
      <div className="hm-wrap">
        <h2 id="hs-ms-h" className="hm-h2 px-title">
          きょうのおねがい
        </h2>
        <p className="hm-lead">
          <span className="keep">毎日 3 つの、</span>
          <span className="keep">小さなおねがい。</span>{" "}
          <span className="keep">ぜんぶかなえると、</span>
          <span className="keep">夢中カプセルが</span>
          <span className="keep">その日だけ もう 1 回引けます。</span>
        </p>
        {day ? <MissionCard day={day} /> : <div className="hs-ms-card is-wait" aria-hidden="true" />}
      </div>
    </section>
  );
}

function MissionCard({ day }: { day: string }) {
  const saved = useSaved();
  const defs = missionsOf(day);
  const m = saved.mission.day === day ? saved.mission : null;
  const progOf = (k: MissionKind, need: number) => Math.min(need, m?.prog[k] ?? 0);
  const okCount = defs.filter((d) => progOf(d.kind, d.need) >= d.need).length;
  const all = okCount === defs.length;

  return (
    <div className={all ? "hs-ms-card is-all" : "hs-ms-card"}>
      <div className="hs-ms-top">
        <p className="hs-ms-day">{`${dayLabel(day)}のおねがい`}</p>
        <p className="hs-ms-count">
          <span className="sr-only">達成</span>
          <b>{okCount}</b> / {defs.length}
        </p>
      </div>
      <ol className="hs-ms-list">
        {defs.map((d) => {
          const n = progOf(d.kind, d.need);
          const ok = n >= d.need;
          const look = LOOK[d.kind];
          return (
            <li key={d.kind} className={ok ? "is-ok" : n > 0 ? "is-going" : undefined} style={{ "--c": look.color } as CSSProperties}>
              <span className="hs-ms-icon" aria-hidden="true">
                <Sprite name={look.sprite} size={34} style={look.sprite === "bandana" ? { color: look.color } : undefined} />
              </span>
              <span className="hs-ms-body">
                <span className="hs-ms-text">{d.text}</span>
                {d.need > 1 && !ok && (
                  <span className="hs-ms-bar" aria-hidden="true">
                    <i style={{ width: `${(n / d.need) * 100}%` }} />
                  </span>
                )}
                <span className="hs-ms-state">{ok ? "達成" : n === 0 ? "未取組" : `${n} / ${d.need}`}</span>
              </span>
              {ok ? (
                <span className="hs-ms-stamp" aria-hidden="true">
                  <Sprite name="crown" size={22} />
                </span>
              ) : (
                <a className="hs-ms-go" href={d.href} onClick={(e) => jumpTo(e, d.href)}>
                  行ってみる<span className="sr-only">{`（${d.text}）`}</span>
                </a>
              )}
            </li>
          );
        })}
      </ol>
      {all ? (
        <div className="hs-ms-done">
          <Sprite name="trophy" size={40} />
          <p>
            <b>ぜんぶかなえました！</b>
            <span className="keep">夢中カプセルが、</span>
            <span className="keep">きょうはもう 1 回引けます。</span>
          </p>
          <a className="hm-btn hm-btn--main" href="#hs-cp-h" onClick={(e) => jumpTo(e, "#hs-cp-h")}>
            夢中カプセルへ
          </a>
        </div>
      ) : (
        <p className="hs-ms-note">
          <span className="keep">ごほうびは、</span>
          <span className="keep">夢中カプセル +1 回。</span>{" "}
          <span className="keep">おねがいは、</span>
          <span className="keep">毎日 0 時にかわります。</span>
        </p>
      )}
    </div>
  );
}
