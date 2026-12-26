import { drawDate, judge, type Draw, type Rank, type TicketResult } from './lotto';
import type { Ticket } from './ticket';

export type DrawMap = ReadonlyMap<number, Draw>;
export type Period = 'week' | 'month' | 'year';

export interface Judged {
  ticket: Ticket;
  result: TicketResult;
}

export function judgeAll(tickets: Ticket[], draws: DrawMap, now = Date.now()): Judged[] {
  return tickets.map((ticket) => ({ ticket, result: judge(ticket.round, ticket.games, draws.get(ticket.round), now) }));
}

export const isSettled = (j: Judged) => j.result.state === 'won' || j.result.state === 'lost';

export interface Summary {
  tickets: number;
  games: number;
  /** 전체 구매금액 */
  spent: number;
  /** 결과가 나온 복권의 구매금액 */
  settledSpent: number;
  won: number;
  /** 당첨금 - 결과가 나온 복권의 구매금액 */
  net: number;
  /** 순손익 / 결과가 나온 구매금액 (%). 결과가 없으면 null */
  roi: number | null;
  waiting: number;
  unclaimed: number;
  rankCounts: Record<Exclude<Rank, 0>, number>;
  lostGames: number;
}

export function summarize(items: Judged[]): Summary {
  const s: Summary = { tickets: items.length, games: 0, spent: 0, settledSpent: 0, won: 0, net: 0, roi: null, waiting: 0, unclaimed: 0, rankCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, lostGames: 0 };
  for (const item of items) {
    const { ticket, result } = item;
    s.games += ticket.games.length;
    s.spent += ticket.amount;
    if (!isSettled(item)) {
      s.waiting += 1;
      continue;
    }
    s.settledSpent += ticket.amount;
    s.won += result.prize;
    if (result.state === 'won' && !ticket.claimed) s.unclaimed += 1;
    for (const m of result.matches) {
      if (m.rank === 0) s.lostGames += 1;
      else s.rankCounts[m.rank] += 1;
    }
  }
  s.net = s.won - s.settledSpent;
  s.roi = s.settledSpent ? (s.net / s.settledSpent) * 100 : null;
  return s;
}

export interface Bucket {
  key: string;
  label: string;
  spent: number;
  won: number;
}

/** 추첨일 기준 집계. 주간은 회차와 같다(매주 1회 추첨). 오래된 순 */
export function bucketize(items: Judged[], period: Period): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const { ticket, result } of items) {
    const date = drawDate(ticket.round);
    const key = period === 'week' ? String(ticket.round).padStart(5, '0') : date.slice(0, period === 'month' ? 7 : 4);
    let bucket = map.get(key);
    if (!bucket) {
      const label = period === 'week' ? `${ticket.round}회` : period === 'month' ? `${date.slice(2, 4)}.${date.slice(5, 7)}` : `${date.slice(0, 4)}년`;
      bucket = { key, label, spent: 0, won: 0 };
      map.set(key, bucket);
    }
    bucket.spent += ticket.amount;
    bucket.won += result.prize;
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** 1~45번 출현 횟수. 결과 배열의 index 0이 1번 */
export function numberFrequency(rows: Iterable<readonly number[]>): number[] {
  const counts = Array<number>(45).fill(0);
  for (const row of rows) for (const n of row) counts[n - 1] += 1;
  return counts;
}
