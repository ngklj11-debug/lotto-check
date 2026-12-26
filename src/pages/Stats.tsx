import { useMemo, useState } from 'preact/hooks';
import { bucketize, numberFrequency, summarize, type Period } from '../core/stats';
import { useApp } from '../state/app';
import { TrendChart } from '../ui/TrendChart';
import { percent, signedWon, won, wonShort } from '../ui/format';
import { Empty, Page, Segmented } from '../ui/parts';

const SPAN: Record<Period, number> = { week: 12, month: 12, year: 10 };
type Source = 'mine' | 'all' | 'recent';

export function Stats() {
  const { judged, draws, latestOfficial } = useApp();
  const [period, setPeriod] = useState<Period>('week');
  const [source, setSource] = useState<Source>('mine');
  const total = useMemo(() => summarize(judged), [judged]);
  const buckets = useMemo(() => bucketize(judged, period).slice(-SPAN[period]), [judged, period]);
  const counts = useMemo(() => {
    if (source === 'mine') return numberFrequency(judged.flatMap((j) => j.ticket.games.map((g) => g.numbers)));
    const rows = [...draws.values()].filter((d) => source === 'all' || d.round > latestOfficial - 100);
    return numberFrequency(rows.map((d) => d.numbers));
  }, [judged, draws, source, latestOfficial]);
  const max = Math.max(1, ...counts);
  const games = total.lostGames + Object.values(total.rankCounts).reduce((a, b) => a + b, 0);

  return (
    <Page title="통계">
      {judged.length ? (
        <>
          <section class="figures" aria-label="누적">
            <div class="figure">
              <span>누적 구매금액</span>
              <strong>{wonShort(total.spent)}</strong>
            </div>
            <div class="figure">
              <span>누적 당첨금</span>
              <strong>{wonShort(total.won)}</strong>
            </div>
            <div class="figure">
              <span>순손익</span>
              <strong class={total.net > 0 ? 'gain' : total.net < 0 ? 'loss' : ''} data-testid="net">
                {signedWon(total.net)}
              </strong>
            </div>
            <div class="figure">
              <span>수익률</span>
              <strong class={total.net > 0 ? 'gain' : total.net < 0 ? 'loss' : ''}>{total.roi === null ? '결과 없음' : percent(total.roi)}</strong>
            </div>
          </section>
          {total.waiting > 0 && <p class="hint">순손익과 수익률에는 결과가 나오지 않은 복권 {total.waiting}장({won(total.spent - total.settledSpent)})이 빠져 있습니다</p>}

          <section class="card">
            <div class="section-head">
              <h2>구매와 당첨 추이</h2>
              <Segmented label="기간" value={period} onChange={setPeriod} options={[['week', '주간'], ['month', '월간'], ['year', '연간']]} />
            </div>
            <TrendChart buckets={buckets} />
            <details>
              <summary>표로 보기</summary>
              <table class="table">
                <thead>
                  <tr>
                    <th>{period === 'week' ? '회차' : '기간'}</th>
                    <th>구매</th>
                    <th>당첨</th>
                    <th>손익</th>
                  </tr>
                </thead>
                <tbody>
                  {buckets.toReversed().map((b) => (
                    <tr key={b.key}>
                      <td>{b.label}</td>
                      <td>{wonShort(b.spent)}</td>
                      <td>{wonShort(b.won)}</td>
                      <td>{signedWon(b.won - b.spent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>

          <section class="card">
            <h2>등수별 당첨 횟수</h2>
            <ul class="ranks">
              {([1, 2, 3, 4, 5] as const).map((r) => (
                <li key={r}>
                  <span>{r}등</span>
                  <strong>{total.rankCounts[r]}회</strong>
                </li>
              ))}
              <li>
                <span>낙첨</span>
                <strong>{total.lostGames}회</strong>
              </li>
            </ul>
            <p class="hint">추첨이 끝난 {games}게임 기준</p>
          </section>
        </>
      ) : (
        <Empty title="복권을 등록하면 구매와 당첨 기록을 여기에 정리합니다">
          <a class="btn btn-primary" href="#/scan">
            복권 등록
          </a>
        </Empty>
      )}

      <section class="card">
        <div class="section-head">
          <h2>번호 출현 횟수</h2>
          <Segmented label="번호 출처" value={source} onChange={setSource} options={[['mine', '내 번호'], ['all', '전체 회차'], ['recent', '최근 100회']]} />
        </div>
        <div class="freq">
          {counts.map((c, i) => (
            <div key={i} class={c === max && c > 0 ? 'freq-cell top' : 'freq-cell'} style={{ '--level': c / max }}>
              <strong>{i + 1}</strong>
              <span>{c}</span>
            </div>
          ))}
        </div>
        <p class="hint">지난 기록일 뿐입니다. 매 회차 모든 번호의 당첨 확률은 같습니다{source === 'mine' ? '' : '. 보너스 번호는 세지 않았습니다'}</p>
      </section>
    </Page>
  );
}
