/*
 * 開いたときの演出の「型」。1 つの演出は opening/<id>.ts の make(W, H, env) が作る Scene。
 * 舞台（secret-opening.tsx）が、白紙（紙の色の画面）→ 文 → Scene の render を毎こま呼ぶ → 終わり（end）で消す、を受け持つ。
 *
 * Scene の約束：
 * - render(ctx, t) は、t ミリ秒（始まりから）の絵を、画面いっぱいの透明なキャンバスに描く（前のこまは消してから描く）。
 *   座標は CSS の px（W × H）。舞台が devicePixelRatio の拡大を入れてある。
 * - 同じ t なら、呼んだ順番に関係なく同じ絵（物が落ちる動きなども、決まった刻みで 0 から数え直す）。確かめるときに好きな時刻で止められるように。
 * - t = 0 の絵は紙で画面全体をおおう（その前の白紙と切れ目なくつながる）。end までに紙はすべて消え、下のホームが見える。
 * - 消えた所（透明）から下のホームが見える。押して飛ばしたときの消し方は舞台がする（キャンバスごと薄くする）。
 * - notes は「音を出す」にした人だけに鳴らす音（t の時刻に）。
 */

export type NoteKind = "box" | "bell" | "chip" | "pop" | "pluck" | "swish";

export type Note = {
  /** 鳴らす時刻（ミリ秒。始まりから） */
  t: number;
  /** 高さ：ド（C5）から何半音か（SCALE[i] でドレミ…）。swish では使わない */
  n?: number;
  /** 強さ 0〜1（ふつう 0.5） */
  v?: number;
  /** 音の種類：box オルゴール（ふつう）・bell 鐘・chip ピコピコ・pop 泡がはじける・pluck 弦・swish 風の音 */
  kind?: NoteKind;
};

export type Env = {
  /** 紙の色（#rrggbb。ダークでは少しくらい） */
  paper: string;
  /** バンダナの 8 色（赤・オレンジ・黄・緑・水色・青・紫・ピンク。ドレミファソラシドの順） */
  dyes: readonly string[];
  /** 形を変える種（同じ種なら同じ絵） */
  seed: number;
  /** 字の書体（ふつう・ドット） */
  font: string;
  pixelFont: string;
  /** 一覧のカードの小さな見本を描くとき（細かい飾りは省いてよい） */
  mini?: boolean;
};

export type Scene = {
  /** 終わる時刻（ミリ秒）。この時刻には紙は残っていないこと */
  end: number;
  render(ctx: CanvasRenderingContext2D, t: number): void;
  notes?: Note[];
  /** 一覧のカードの見本に使う時刻（なければ end の 4 割のところ） */
  preview?: number;
  /** 終わったときの片付け（裏で使った大きなキャンバスを 0 にして、メモリを返す。iPhone はキャンバスの合計に上限がある） */
  dispose?(): void;
};

export type MakeScene = (W: number, H: number, env: Env) => Scene;
