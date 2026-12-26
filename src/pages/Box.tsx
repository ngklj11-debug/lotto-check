import { Search } from 'lucide-preact';
import { useMemo, useState } from 'preact/hooks';
import { isSettled, type Judged } from '../core/stats';
import { MODE_LABEL } from '../core/lotto';
import { useApp } from '../state/app';
import { go } from '../state/route';
import { won } from '../ui/format';
import { Empty, Page, Slip } from '../ui/parts';

type Filter = 'all' | 'waiting' | 'won' | 'lost' | 'unclaimed';
type Sort = 'round' | 'round-old' | 'prize' | 'added';

const FILTERS: [Filter, string][] = [['all', '전체'], ['waiting', '대기'], ['won', '당첨'], ['lost', '낙첨'], ['unclaimed', '미수령']];
const SORTS: [Sort, string][] = [['round', '최근 회차순'], ['round-old', '오래된 회차순'], ['prize', '당첨금 높은순'], ['added', '최근 등록순']];

const TEST: Record<Filter, (j: Judged) => boolean> = {
  all: () => true,
  waiting: (j) => !isSettled(j),
  won: (j) => j.result.state === 'won',
  lost: (j) => j.result.state === 'lost',
  unclaimed: (j) => j.result.state === 'won' && !j.ticket.claimed,
};

/** "1255"는 회차, "7 12 23"은 번호가 모두 들어 있는 게임, "수동"은 구분으로 찾는다 */
function matchesQuery(j: Judged, query: string): boolean {
  const terms = query.split(/[\s,]+/).filter(Boolean);
  const rounds = terms.filter((t) => /^\d{3,4}회?$/.test(t) || /^\d+회$/.test(t)).map((t) => parseInt(t, 10));
  const numbers = terms.filter((t) => /^\d{1,2}$/.test(t)).map(Number);
  const words = terms.filter((t) => !/^\d+회?$/.test(t));
  return (
    rounds.every((r) => r === j.ticket.round) &&
    (!numbers.length || j.ticket.games.some((g) => numbers.every((n) => g.numbers.includes(n)))) &&
    words.every((w) => j.ticket.games.some((g) => MODE_LABEL[g.mode] === w))
  );
}

const COMPARE: Record<Sort, (a: Judged, b: Judged) => number> = {
  round: (a, b) => b.ticket.round - a.ticket.round || b.ticket.createdAt - a.ticket.createdAt,
  'round-old': (a, b) => a.ticket.round - b.ticket.round || a.ticket.createdAt - b.ticket.createdAt,
  prize: (a, b) => b.result.prize - a.result.prize || b.ticket.round - a.ticket.round,
  added: (a, b) => b.ticket.createdAt - a.ticket.createdAt,
};
const PAGE_SIZE = 60;

export function Box({ mode, value }: { mode?: string; value?: string }) {
  const { judged, draws, ready } = useApp();
  const filter: Filter = mode === 'state' && FILTERS.some(([f]) => f === value) ? (value as Filter) : 'all';
  const [query, setQuery] = useState(mode === 'round' ? `${value}회` : '');
  const [sort, setSort] = useState<Sort>('round');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const list = useMemo(() => judged.filter((j) => TEST[filter](j) && matchesQuery(j, query)).sort(COMPARE[sort]), [judged, filter, query, sort]);

  return (
    <Page title="보관함">
      <div class="search">
        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input type="search" aria-label="회차나 번호 검색" placeholder="회차 또는 번호" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      </div>
      <div class="filters">
        <div class="chips" role="group" aria-label="상태">
          {FILTERS.map(([f, label]) => (
            <button key={f} class="chip" aria-pressed={f === filter} onClick={() => go(f === 'all' ? 'box' : `box/state/${f}`, true)}>
              {label}
            </button>
          ))}
        </div>
        <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.currentTarget.value as Sort)}>
          {SORTS.map(([s, label]) => (
            <option key={s} value={s}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {ready && !judged.length && (
        <Empty title="등록한 복권이 없습니다">
          <a class="btn btn-primary" href="#/scan">
            첫 복권 등록
          </a>
        </Empty>
      )}
      {judged.length > 0 && !list.length && <Empty title="조건에 맞는 복권이 없습니다" />}
      {list.length > 0 && (
        <p class="hint" data-testid="box-count">
          {list.length}장, 구매 {won(list.reduce((s, j) => s + j.ticket.amount, 0))}
        </p>
      )}
      <div class="slips">
        {list.slice(0, limit).map((j) => (
          <Slip key={j.ticket.id} item={j} draw={draws.get(j.ticket.round)} href={`#/ticket/${j.ticket.id}`} />
        ))}
      </div>
      {list.length > limit && (
        <button class="btn btn-block" onClick={() => setLimit(limit + PAGE_SIZE)}>
          더 보기
        </button>
      )}
    </Page>
  );
}
