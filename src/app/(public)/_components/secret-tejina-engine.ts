/*
 * しろの てじな（secret-tejina.tsx）の ショーの 進行係。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * てじな 1 つ ＝ async の 関数 1 つ（だいほんを 上から 読む とおり）。せりふ（tell）・待つ（wait）・きく（ask）を ならべる。
 * - ［とばす］：いまの 待ちと、つぎに きく までの 待ちを ぜんぶ 0 に（えは さいごの 形に なる。音は とちゅうの 分を 鳴らさない）
 * - 止める（hold）：画面の 外・ほかの タブ・白紙の 演出の あいだは、のこりの 時間を おぼえて 止まる。もどると つづきから
 * - やめる（cut）：番号（tok）を かえる。まえの だいほんの つづきは 二度と 動かない（約束が とけない まま 捨てられる）
 * - 答えが あわない とき（ぜんぶ「ない」・れつの 答えが ちがう）は、あてずっぽうを 言わずに「もう一回」（oops）
 * - viewer：確かめる用の おきゃくさん（auto。待たずに だいほんを そのまま 通す。ごほうびは 動かさない）
 */
import * as D from "./secret-tejina-data";
import type { Face, TrickId } from "./secret-tejina-data";

export type Act = "idle" | "bow" | "talk" | "think" | "cast" | "jump" | "shock" | "blind" | "sniff" | "blow" | "wink";
/** きく こと：ok（ボタン 1 つ）・yesno（ある／ない）・col（どの れつ）・step（n かい うごいた。0 は 名まえの 文字の かず） */
export type Ask = { k: "ok"; label: string; small?: boolean } | { k: "yesno"; back: boolean } | { k: "col" } | { k: "step"; n: number };
export type Answer = "ok" | "yes" | "no" | "back" | 0 | 1 | 2;
export type Form = "pile" | "down" | "up" | "blow";
export type Table =
  | { k: "none" }
  | { k: "title" }
  | { k: "nums"; max: number }
  | { k: "card"; i: number; all: number; tint: number; nums: readonly number[]; rev: boolean; out: "" | "yes" | "no" }
  | { k: "hat"; n: number | null }
  | { k: "cols"; pics: readonly string[]; order: readonly number[]; form: Form; show: { pic: string; ok: boolean; bye: boolean } | null }
  | { k: "grid"; names: readonly string[]; gone: readonly number[]; win: number | null }
  | { k: "faces"; cards: readonly Face[]; set: "first" | "after"; form: Form };
/** たねあかしで つかう、いま 見た ショーの こと */
export type Seen = { n: number; small: boolean; script: number; sym: number; names: readonly string[]; first: readonly Face[]; after: readonly Face[] };
export type Sfx = "open" | "flick" | "deal" | "gather" | "yes" | "no" | "roll" | "smoke" | "pop" | "oops" | "blow" | "tada" | "ask" | "sniff";
export type Ui = {
  scr: "menu" | "show" | "end" | "oops" | "tane";
  id: TrickId;
  say: string;
  act: Act;
  /** うごきを はじめから（せりふ・ぼうしの けむり・つる・はくしゅ の たびに ふえる） */
  beat: number;
  smoke: number;
  crane: number;
  cheer: number;
  /** たいこが 鳴っている・うさぎが 出ている・ぼうしから とびだした もの */
  roll: boolean;
  bunny: boolean;
  pop: string;
  table: Table;
  ask: Ask | null;
  /** しろの 番（ボタンは きかない）・［とばす］を 出す・止まっている（play：白紙の 演出の あと。［つづき］を おすまで） */
  busy: boolean;
  skip: boolean;
  held: "" | "away" | "play";
  small: boolean;
  step: number;
  seen: Seen;
};

type Hooks = {
  /** よみあげ（せりふと、見えない 人の ための ひとこと） */
  live: (text: string) => void;
  sfx: (name: Sfx) => void;
  /** てじなが さいごまで 見られた（答えが 画面に 出た） */
  done: (id: TrickId) => void;
  calm: () => boolean;
  rand: () => number;
};
export type Viewer = { ask: (a: Ask, ui: Ui) => Answer; end: (r: Result) => void };
export type Result = { id: TrickId; ok: boolean; n?: number; pic?: string; at?: number; cards?: readonly Face[] };

const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;

/** たねあかしの せりふ（1 まいずつ。えは secret-tejina.tsx の Tane） */
export const TANE: Readonly<Record<TrickId, readonly (readonly [Act, (s: Seen) => string])[]>> = {
  suuji: [
    ["wink", (s) => `カードの いちばん 小さい すうじが たね！ ${D.keysOf(s.small).join("・")}だよ。`],
    ["talk", (s) => `「ある」の カードの いちばん 小さい すうじを たすだけ。ほら、${s.n}！`],
    ["think", () => "この カードに「ある」よ。ぼくの すうじは なあに？"],
    ["wink", () => "もう てじなしだね！ カードで おうちの 人に やってみて。"],
  ],
  e: [
    ["wink", () => "えらんだ れつを、いつも まん中に はさんで あつめるんだ。"],
    ["talk", () => "すると、えの いる ところは きいろの ますだけに なっていくよ。"],
    ["talk", () => "3\u00a0かい やると、かならず まん中の 8\u00a0まいめ！"],
    ["wink", () => "えの カードや トランプ 15\u00a0まいで できるよ。やってみてね！"],
  ],
  oni: [
    ["wink", () => "ますを 2\u00a0色に ぬってみたよ。1\u00a0かい うごくと、かならず ちがう 色！"],
    ["talk", () => "さいしょに 名まえの 文字だけ うごくと、みんな オレンジに つくんだ。"],
    ["talk", () => "だから、いまの 色が わかる！ ちがう 色の えを とるだけ。"],
    ["wink", () => "さっきの ひみつの メモだよ。紙に えを かいて、やってみて！"],
  ],
  kieta: [
    ["wink", () => "カードを おして、下の 5\u00a0まいに あるか さがしてみて！"],
    ["talk", () => "ぜんぶ べつの カード！ どれを おぼえても きえるんだ。"],
    ["wink", () => "みんな じぶんの カードしか 見てないから、気が つかないんだ。"],
  ],
};
const ORDER = Array.from({ length: 15 }, (_, i) => i);
const START = D.deckOf();

export function createShow(hooks: Hooks) {
  let ui: Ui = {
    scr: "menu", id: "suuji", say: "どの てじなが 見たい？ えらんでね！", act: "idle", beat: 0, smoke: 0, crane: 0, cheer: 0, roll: false, bunny: false, pop: "",
    table: { k: "none" }, ask: null, busy: false, skip: false, held: "", small: false, step: 0,
    seen: { n: 19, small: false, script: 0, sym: 0, names: D.boardOf(() => 0.5), first: START.first, after: START.after },
  };
  const subs = new Set<() => void>();
  const set = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    for (const f of subs) f();
  };
  const pick = <T,>(a: readonly T[]): T => a[Math.min(a.length - 1, Math.floor(hooks.rand() * a.length))];

  /* ───── 時計 ───── */

  let tok = 0;
  let fast = false;
  let viewer: Viewer | null = null;
  let nap: { left: number; from: number; t: number; go: () => void } | null = null;
  const why = new Set<"far" | "hide" | "play">();
  let reply: ((x: Answer) => void) | null = null;
  let shows = 0;
  let script = -1;

  const arm = () => {
    if (!nap || ui.held) return;
    nap.from = performance.now();
    nap.t = window.setTimeout(wake, nap.left);
  };
  function wake() {
    const n = nap;
    if (!n) return;
    window.clearTimeout(n.t);
    nap = null;
    n.go();
  }
  const wait = (ms: number) =>
    new Promise<void>((go) => {
      if (fast || viewer) {
        go();
        return;
      }
      nap = { left: hooks.calm() ? ms * 0.6 : ms, from: 0, t: 0, go };
      arm();
    });
  const ask = (a: Ask) =>
    new Promise<Answer>((go) => {
      fast = false;
      if (viewer) {
        go(viewer.ask(a, ui));
        return;
      }
      reply = go;
      set({ ask: a, busy: false, skip: false });
    });
  /** まえの だいほんを やめる（つづきは もう 動かない） */
  function cut() {
    tok++;
    if (nap) window.clearTimeout(nap.t);
    nap = null;
    reply = null;
    fast = false;
    hold("play", false);
  }
  /** 止める わけ（1 つでも あれば 止まる）。のこりの 時間を おぼえておく */
  function hold(k: "far" | "hide" | "play", on: boolean) {
    if (on ? k === "play" && !nap : !why.has(k)) return;
    if (on) why.add(k);
    else why.delete(k);
    const held = why.has("play") ? "play" : why.size ? "away" : "";
    if (held === ui.held) return;
    const was = ui.held;
    if (!was && nap) {
      window.clearTimeout(nap.t);
      nap.left = Math.max(0, nap.left - (performance.now() - nap.from));
    }
    set({ held });
    if (!held) arm();
  }
  const sfx = (name: Sfx) => {
    if (!fast && !viewer) hooks.sfx(name);
  };
  /** せりふ（more は 読み上げだけ） */
  function tell(say: string, act: Act, more = "") {
    set({ say, act, beat: ui.beat + 1 });
    if (!viewer && !fast) hooks.live(`${say}${more}`);
  }
  /** たいこ：ドロドロドロ… */
  async function roll(ms: number) {
    set({ roll: true });
    sfx("roll");
    await wait(ms);
    set({ roll: false });
  }

  /* ───── さいごの ばめん ───── */

  function finale(say: string, r: Omit<Result, "id" | "ok">, more = "") {
    fast = false;
    set({ scr: "end", ask: null, busy: false, skip: false, roll: false, bunny: false, cheer: ui.cheer + 1 });
    tell(say, "jump", more);
    if (viewer) viewer.end({ id: ui.id, ok: true, ...r });
    else {
      hooks.sfx("tada");
      hooks.done(ui.id);
    }
  }
  /** 答えが あわない：あてずっぽうは 言わない */
  function oops(say: string) {
    fast = false;
    set({ scr: "oops", ask: null, busy: false, skip: false, roll: false, bunny: false });
    tell(say, "shock");
    if (viewer) viewer.end({ id: ui.id, ok: false });
    else hooks.sfx("oops");
  }

  /* ───── だいほん ───── */

  const PLAY: Record<TrickId, () => Promise<void>> = {
    async suuji() {
      set({ table: { k: "nums", max: D.maxOf(ui.small) } });
      tell("すうじを 1\u00a0つ、心の 中で きめてね。ないしょだよ！", "talk", `1\u00a0から ${D.maxOf(ui.small)} までの すうじです。`);
      await ask({ k: "ok", label: "きめた！", small: true });
      const small = ui.small;
      const keys = D.shuffle(D.keysOf(small), hooks.rand);
      const faces = keys.map((k) => D.shuffle(D.numsOf(k, small), hooks.rand));
      const tints = D.shuffle([0, 1, 2, 3, 4, 5, 6, 7], hooks.rand);
      const yes: boolean[] = [];
      const gag = small ? 1 : 2;
      const flip = shows % 2 === 0;
      for (let i = 0, joked = false; i < keys.length; ) {
        const card = { k: "card", i, all: keys.length, tint: tints[i], nums: faces[i], rev: false, out: "" } as const;
        const joke = i === gag && !joked;
        set({ table: { ...card, rev: joke && flip }, busy: true });
        sfx("flick");
        if (joke) {
          // うさぎさんが まちがえて 出てくる・カードが さかさま（1 回おき）
          joked = true;
          await wait(350);
          if (!flip) set({ bunny: true });
          sfx(flip ? "oops" : "pop");
          tell(flip ? "あれれ？ さかさまに なっちゃった！" : "うさぎさん、いまじゃ ないよ！", "shock");
          await wait(flip ? 1100 : 1500);
          set({ bunny: false, table: card });
        }
        tell(i === 0 ? "この カードに、あなたの すうじは ある？" : i === keys.length - 1 ? "さいごの カード！ これには ある？" : pick(["これには ある？", "この カードには？", "じゃあ、これは？"]), "talk", `${nb(i + 1, "まいめ")}の カード：${[...faces[i]].sort((a, b) => a - b).join("、")}`);
        const a = await ask({ k: "yesno", back: i > 0 });
        if (a === "back") {
          i--;
          continue;
        }
        yes[i] = a === "yes";
        sfx(yes[i] ? "yes" : "no");
        set({ table: { ...card, out: yes[i] ? "yes" : "no" }, busy: true });
        tell(pick(yes[i] ? ["ふむふむ…", "ある んだね…", "ほうほう…"] : ["なるほど…", "ない んだね…", "ふーむ…"]), "think");
        await wait(520);
        i++;
      }
      const n = D.sumOf(keys.filter((_, i) => yes[i]));
      if (!n) return oops(`あれれ？ どれにも ないの？ 1\u00a0から ${D.maxOf(small)} の すうじで、もう一回！`);
      set({ table: { k: "hat", n: null }, ask: null, busy: true, skip: true, seen: { ...ui.seen, n, small } });
      tell("むむむ… 見えてきた…", "think");
      await wait(1100);
      await roll(1000);
      if (shows % 2 === 1) {
        tell("わっ、つるが 出ちゃった！", "shock");
        sfx("pop");
        set({ crane: ui.crane + 1 });
        await wait(1500);
      } else {
        const p = pick(D.POPS);
        tell(`あれ？「${p}」が 出ちゃった！`, "shock");
        sfx("pop");
        set({ pop: p });
        await wait(1500);
        set({ pop: "" });
      }
      tell("こんどこそ… えいっ！", "cast");
      sfx("smoke");
      set({ smoke: ui.smoke + 1 });
      await wait(700);
      set({ table: { k: "hat", n } });
      finale(`あなたの すうじは、${n}！`, { n });
    },

    async e() {
      const pics = D.shuffle(D.PICS, hooks.rand).slice(0, 15);
      let order: number[] = ORDER;
      const put = (form: Form) => set({ table: { k: "cols", pics, order, form, show: null } });
      put("pile");
      tell("えの カードを ならべるよ。", "cast");
      await wait(400);
      put("up");
      sfx("deal");
      await wait(900);
      tell("すきな えを 1\u00a0つ おぼえてね。ないしょだよ！", "talk", pics.join("、"));
      await ask({ k: "ok", label: "おぼえた！" });
      const told: number[][] = [];
      for (let r = 0; r < 3; r++) {
        tell(["その えは、どの れつに ある？", "もう一回！ こんどは、どの れつ？", "さいごだよ。どの れつに ある？"][r], "talk");
        const c = Number(await ask({ k: "col" }));
        told.push(D.colOf(order, c));
        order = D.gather(order, c);
        set({ ask: null, busy: true, skip: true });
        tell(r < 2 ? "ふむふむ。あつめて、もう一回 ならべるね。" : "ふむふむ… ぜんぶ あつめて…", "think");
        sfx("gather");
        put("pile");
        await wait(1150);
        if (r === 2) break;
        put("up");
        sfx("deal");
        await wait(950);
      }
      const star = order[D.MIDDLE];
      if (!told.every((s) => s.includes(star))) return oops("あれれ？ えが まいごに なっちゃった。もう一回 やろう！");
      // はじめは わざと まちがえて みせる（1 回おきに、じぶんの えを 出して しまう）
      const me = shows % 2 === 0;
      const pic = me ? "しろ" : pics[pick(order.filter((x) => !told[2].includes(x)))];
      const card = { k: "cols", pics, order, form: "pile" } as const;
      tell("わかったぞ… これでしょ！", "cast");
      sfx("flick");
      set({ table: { ...card, show: { pic, ok: false, bye: false } } });
      await wait(me ? 1000 : 1500);
      if (me) {
        tell("わわっ、ぼくの えだった！", "shock");
        sfx("oops");
        await wait(1300);
      } else tell("…なーんちゃって！", "wink");
      sfx("flick");
      set({ table: { ...card, show: { pic, ok: false, bye: true } } });
      await wait(me ? 700 : 1000);
      set({ table: { ...card, show: null } });
      tell("ほんとうは…", "think");
      await roll(1100);
      sfx("smoke");
      set({ smoke: ui.smoke + 1, table: { ...card, show: { pic: pics[star], ok: true, bye: false } } });
      finale(`あなたの えは、「${pics[star]}」！`, { pic: pics[star], at: star });
    },

    async oni() {
      script = (script < 0 ? Math.floor(hooks.rand() * D.SCRIPTS.length) : script + 1) % D.SCRIPTS.length;
      const sym = Math.floor(hooks.rand() * 8) % 8;
      const steps = D.scriptOf(script, sym);
      const names = D.boardOf(hooks.rand);
      let gone: number[] = [];
      const put = (win: number | null) => set({ table: { k: "grid", names, gone, win } });
      set({ seen: { ...ui.seen, script, sym, names } });
      put(null);
      tell("すきな えに ゆびを おいてね。ぼくは 目かくし するよ！", "blind", `えは 3\u00a0だんに 3\u00a0つずつ。上の だんから ${names.join("、")}。`);
      await ask({ k: "ok", label: "おいた！" });
      const ex = pick(names.filter((k) => D.lenOf(k) === 2));
      for (const [i, s] of steps.entries()) {
        const end = i === steps.length - 1;
        tell(
          i === 0 ? `名まえの 文字の かずだけ うごいて！「${ex}」なら ${nb(2, "かい")}！` : i === 1 ? `こんどは ${nb(s.move, "かい")} うごいて！ えの ない ところは 通れないよ。` : end ? `さいご！ ${nb(s.move, "かい")} うごいて！` : `${nb(s.move, "かい")} うごいて！${i === 2 ? " もどっても いいよ。" : ""}`,
          "blind",
          i === 0 ? "上、下、左、右に 1\u00a0つずつ。ななめは だめです。" : "",
        );
        await ask({ k: "step", n: s.move });
        set({ busy: true, skip: true, ask: null });
        tell(pick(["くんくん… くんくん…", "むむむ… この かんじは…", "ふむふむ… きこえる…"]), "sniff");
        sfx("sniff");
        await wait(900);
        gone = [...gone, ...s.out];
        put(null);
        sfx("no");
        if (end) break;
        tell(`${s.out.map((q) => `「${names[q]}」`).join("と ")}には… いないね！`, "cast", "その えを とりました。");
        await wait(1400);
        if (i === 1) {
          // 目かくしの しろだけ 気が つかない
          set({ crane: ui.crane + 1 });
          sfx("sniff");
          tell("あれ？ いま なにか とんだ？", "blind");
          await wait(1300);
        }
      }
      const win = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((q) => !gone.includes(q)) ?? 4;
      await roll(900);
      put(win);
      finale(`ここに いるね！「${names[win]}」の 上！`, { at: win });
    },

    async kieta() {
      const { first, after } = D.deckOf(hooks.rand);
      const put = (form: Form, which: "first" | "after" = "first") => set({ table: { k: "faces", cards: which === "first" ? first : after, set: which, form } });
      set({ seen: { ...ui.seen, first, after } });
      put("pile");
      await wait(250);
      put("up");
      sfx("deal");
      tell("1\u00a0まいだけ、じーっと 見て おぼえてね。ないしょだよ！", "talk", first.map(D.faceName).join("、"));
      await ask({ k: "ok", label: "おぼえた！" });
      set({ ask: null, busy: true, skip: true });
      tell("うらがえして…", "cast");
      sfx("flick");
      put("down");
      await wait(900);
      tell("ふーーーっ！", "blow");
      sfx("blow");
      put("blow");
      await wait(1300);
      put("pile");
      tell("あなたの カードよ… きえろ〜！", "cast");
      await roll(1200);
      sfx("smoke");
      set({ smoke: ui.smoke + 1 });
      put("pile", "after");
      await wait(450);
      put("up", "after");
      finale("ほらね！ あなたの カードだけ きえちゃった！", { cards: after }, `のこった カード：${after.map(D.faceName).join("、")}`);
    },
  };

  /* ───── 外から よぶ ところ ───── */

  async function play(id: TrickId) {
    cut();
    const me = tok;
    const again = ui.scr !== "menu" && ui.id === id;
    shows++;
    set({ scr: "show", id, ask: null, busy: true, skip: !again, table: { k: again ? "none" : "title" }, roll: false, bunny: false, pop: "", step: 0 });
    sfx(again ? "flick" : "open");
    if (again) {
      tell("もう一回 いくよ！", "bow");
      await wait(900);
    } else {
      tell(shows === 1 ? "いらっしゃいませ！ てじなショーの はじまりだよ！" : `つぎは「${D.nameOf(id)}」だよ！`, "bow");
      await wait(shows === 1 ? 2000 : 1500);
    }
    if (me !== tok) return;
    set({ skip: false });
    await PLAY[id]();
  }

  /** ないしょの ときに えや すうじを さわった・しろを おした */
  function hush() {
    if (ui.scr !== "show" || ui.ask?.k !== "ok" || ui.busy || ui.held) return;
    tell(pick(["しーっ！ 言っちゃ だめ。心の 中でね。", "わわっ、見てない 見てない！ ないしょだよ。", "おしえちゃ だめ〜！ ないしょでね。"]), "shock");
    sfx("ask");
  }

  return {
    get: () => ui,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    play: (id: TrickId) => void play(id),
    /** 答える（しろの 番・止まっている ときは きかない） */
    answer(x: Answer) {
      const go = reply;
      if (!go || ui.held) return;
      reply = null;
      go(x);
    },
    skip() {
      if (!ui.skip) return;
      fast = true;
      wake();
    },
    small() {
      if (ui.ask?.k !== "ok" || !ui.ask.small) return;
      const small = !ui.small;
      set({ small, table: { k: "nums", max: D.maxOf(small) } });
      tell(`1\u00a0から ${D.maxOf(small)} の 中から、1\u00a0つ きめてね。`, "talk");
    },
    hush,
    poke() {
      if (ui.scr !== "menu") {
        if (ui.scr === "end") tell("えっへん！ たねも しりたい？", "wink");
        else hush();
        return;
      }
      const p = pick(D.POPS.filter((x) => x !== ui.pop));
      set({ pop: p });
      tell(pick([`ぽんっ！「${p}」が 出たよ。`, `あれ？「${p}」が 出ちゃった。`, `ちちんぷいぷい… 「${p}」！`]), "cast");
      sfx("pop");
    },
    /** 「ちがうよ」：しろが びっくりする（答えは かえない） */
    wrong(id: TrickId) {
      tell(id === "suuji" ? "ええっ！？ カードを 見まちがえた かも。もう一回 やってみて！" : "ええっ！？ どこかで まちがえた かも。もう一回 やってみて！", "shock");
      sfx("oops");
    },
    /** たねあかし（step まいめ） */
    tane(id: TrickId, step = 0) {
      cut();
      set({ scr: "tane", id, step, ask: null, busy: false, skip: false, roll: false, bunny: false, pop: "" });
      const [act, say] = TANE[id][step];
      tell(say(ui.seen), act, `（たねあかし ${step + 1} / ${TANE[id].length}）`);
      sfx("flick");
    },
    say: tell,
    menu(say = "つぎは どの てじなが いい？") {
      cut();
      set({ scr: "menu", ask: null, busy: false, skip: false, roll: false, bunny: false, pop: "", table: { k: "none" }, step: 0 });
      tell(say, "idle");
    },
    hold,
    cut,
    /** 確かめる用：おきゃくさん v で さいごまで 通す（音・ごほうび・待ち時間なし） */
    auto: (id: TrickId, v: Viewer["ask"], small = false) =>
      new Promise<Result>((end) => {
        cut();
        viewer = { ask: v, end: (r) => ((viewer = null), end(r)) };
        set({ small });
        void play(id);
      }),
  };
}
export type Show = ReturnType<typeof createShow>;
