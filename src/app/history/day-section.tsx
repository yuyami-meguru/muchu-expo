import type { CSSProperties } from "react";
import { DayChart } from "./day-chart";
import { ACTIVE_15M, DAY_FROM_MIN, DEVICES_DAY, DEVICES_OPEN, KINDS_OPEN, MORE, NEW_15M, OPEN_RANGE, PAGES_OPEN, REQUESTS_OPEN } from "./day-data";

/*
 * 「サイトのあゆみ」の「当日の数字」の章（数は day-data.ts）。
 * 上から：大きな数 4 つ → 15 分ごとの棒グラフ（表でも読める）→ 端末の種類（1 本の帯）と、よく開かれたページ（横の棒）→ ほかの数 → 数え方の注意。
 */

const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const comma = (n: number) => n.toLocaleString("ja-JP");

export function DaySection() {
  const kindsTotal = KINDS_OPEN.reduce((a, k) => a + k.n, 0);
  const share = (n: number) => Math.round((n / kindsTotal) * 100);
  const pageTop = Math.max(...PAGES_OPEN.map((p) => p.n));
  const peak = ACTIVE_15M.indexOf(Math.max(...ACTIVE_15M));
  const span = (i: number) => `${hm(DAY_FROM_MIN + i * 15)}〜${hm(DAY_FROM_MIN + (i + 1) * 15)}`;
  const kindsLabel = KINDS_OPEN.map((k) => `${k.label} ${k.n} 台（${share(k.n)}%）`).join("、");

  return (
    <section className="hx-sec hx-day-sec" aria-labelledby="hx-day-h">
      <div className="hx-sec-head">
        <p className="hx-sec-en">On the day</p>
        <h2 id="hx-day-h">当日の数字</h2>
        <p className="hx-sec-lead">
          <span className="keep">2026 年 11 月 28 日（土）。</span>
          <span className="keep">本番の 4 時間に、</span>
          <span className="keep">このサイトがどれくらい開かれたか。</span>
        </p>
      </div>

      <div className="hx-nums hx-nums--day">
        <dl>
          <div>
            <dt>台の端末で開かれた（本番の 4 時間）</dt>
            <dd>
              <span className="hx-approx">約</span>
              {DEVICES_OPEN}
            </dd>
          </div>
          <div>
            <dt>台（この日 1 日で）</dt>
            <dd>
              <span className="hx-approx">約</span>
              {DEVICES_DAY}
            </dd>
          </div>
          <div>
            <dt>回の通信（本番の 4 時間）</dt>
            <dd>{comma(REQUESTS_OPEN)}</dd>
          </div>
          <div>
            <dt>台（いちばん多かった 15 分。{span(peak)}）</dt>
            <dd>{ACTIVE_15M[peak]}</dd>
          </div>
        </dl>
      </div>

      <figure className="hx-fig">
        <figcaption>
          <span className="hx-fig-h">15 分ごとの、サイトを開いていた端末</span>
          <span className="hx-fig-note">
            <span className="keep">いちばん多かったのは、</span>
            <span className="keep">本番が終わった直後の {span(peak)}（{ACTIVE_15M[peak]} 台）。</span>
            <span className="keep">アンケートの送信も、</span>
            <span className="keep">この時間に集まりました。</span>
          </span>
        </figcaption>
        <DayChart values={ACTIVE_15M} fromMin={DAY_FROM_MIN} open={OPEN_RANGE} label="15 分ごとの、サイトを開いていた端末の数（8:00〜18:00）" />
        <details className="hx-table">
          <summary>表で見る</summary>
          <table>
            <caption className="sr-only">15 分ごとの、サイトを開いていた端末と、はじめて開いた端末の数</caption>
            <thead>
              <tr>
                <th scope="col">時間</th>
                <th scope="col">開いていた端末</th>
                <th scope="col">はじめて開いた端末</th>
              </tr>
            </thead>
            <tbody>
              {ACTIVE_15M.map((v, i) => (
                <tr key={i} className={i >= OPEN_RANGE[0] && i < OPEN_RANGE[1] ? "is-open" : undefined}>
                  <th scope="row">{span(i)}</th>
                  <td>{v}</td>
                  <td>{NEW_15M[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </figure>

      <div className="hx-fig-row">
        <figure className="hx-fig">
          <figcaption>
            <span className="hx-fig-h">開いた端末の種類</span>
            <span className="hx-fig-note">本番の 4 時間・約 {kindsTotal} 台</span>
          </figcaption>
          <div className="hx-seg" role="img" aria-label={kindsLabel}>
            {KINDS_OPEN.map((k) => (
              <span key={k.key} style={{ flexGrow: k.n, background: k.color }} title={`${k.label}：${k.n} 台（${share(k.n)}%）`}>
                {share(k.n) >= 12 && <em>{share(k.n)}%</em>}
              </span>
            ))}
          </div>
          <ul className="hx-legend" aria-hidden="true">
            {KINDS_OPEN.map((k) => (
              <li key={k.key}>
                <i style={{ background: k.color }} />
                {k.label}
                <b>
                  {k.n} 台{share(k.n) >= 12 ? "" : `（${share(k.n)}%）`}
                </b>
              </li>
            ))}
          </ul>
        </figure>

        <figure className="hx-fig">
          <figcaption>
            <span className="hx-fig-h">よく開かれたページ</span>
            <span className="hx-fig-note">本番の 4 時間に読みこまれた回数</span>
          </figcaption>
          <ol className="hx-rank">
            {PAGES_OPEN.map((p) => (
              <li key={p.href}>
                <span className="hx-rank-name">{p.label}</span>
                <span className="hx-rank-bar">
                  <i style={{ "--p": p.n / pageTop } as CSSProperties} />
                  <b>{p.n}</b>
                </span>
              </li>
            ))}
          </ol>
        </figure>
      </div>

      <ul className="hx-more" aria-label="ほかの数字">
        <li>
          <b>
            {comma(MORE.shopPages)}
            <small>回</small>
          </b>
          <span>
            <span className="keep">お店・出し物の {MORE.shopPageCount} ページが</span>
            <span className="keep">読みこまれた（本番の 4 時間）</span>
          </span>
        </li>
        <li>
          <b>
            {MORE.shopUpdates}
            <small>回</small>
          </b>
          <span>
            <span className="keep">お店の情報（営業中・売り切れ・メニューなど）が</span>
            <span className="keep">書きかえられた（本番の 4 時間）</span>
          </span>
        </li>
        <li>
          <b>
            {MORE.surveyAnswers}
            <small>件</small>
          </b>
          <span>
            <span className="keep">アンケートの回答</span>
            <span className="keep">（{MORE.surveyAsOf}）</span>
          </span>
        </li>
      </ul>

      <p className="hx-fine">
        数字は、この日（8:00〜24:00）にこのサイトへ届いた通信の記録から数えました（アンケートの回答の件数だけは、実行委員の集計の数です）。通信の回数は、ページ・画像・文字の形などを読みこんだ回数です。端末の数は、回線と機種の組み合わせから数えたおおよその数です（検索サイトなどのロボットは入れていません）。ページの回数には、開く前の先読みもふくみます。
      </p>
    </section>
  );
}
