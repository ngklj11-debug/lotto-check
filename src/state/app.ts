/** 화면 전체가 함께 쓰는 상태: 복권, 당첨번호, 현재 시각 */
import { liveQuery } from 'dexie';
import { useSyncExternalStore } from 'preact/compat';
import type { ManualDraw } from '../core/backup';
import { lastDrawnRound, type Draw } from '../core/lotto';
import { judgeAll, type Judged } from '../core/stats';
import type { Ticket } from '../core/ticket';
import { cachedDraws, fetchDraws, type DrawSnapshot } from '../data/drawSource';
import { db } from '../data/db';

export interface AppState {
  ready: boolean;
  tickets: Ticket[];
  judged: Judged[];
  draws: ReadonlyMap<number, Draw>;
  /** 공식 데이터가 있는 가장 최근 회차. 없으면 0 */
  latestOfficial: number;
  drawStatus: 'loading' | 'ok' | 'error';
  drawUpdatedAt: string | null;
  drawSource: string | null;
  now: number;
}

let state: AppState = { ready: false, tickets: [], judged: [], draws: new Map(), latestOfficial: 0, drawStatus: 'loading', drawUpdatedAt: null, drawSource: null, now: Date.now() };
let official: DrawSnapshot | null = null;
let manual: ManualDraw[] = [];
const listeners = new Set<() => void>();

function publish(patch: Partial<AppState>): void {
  const next = { ...state, ...patch, now: Date.now() };
  // 공식 결과가 나온 회차는 직접 입력한 결과보다 우선한다
  const draws = new Map<number, Draw>();
  for (const m of manual) draws.set(m.round, { ...m, prizes: Array(5).fill(null), winners: Array(5).fill(null), manual: true });
  for (const d of official?.draws ?? []) draws.set(d.round, d);
  next.draws = draws;
  next.latestOfficial = official?.draws.at(-1)?.round ?? 0;
  next.drawUpdatedAt = official?.updatedAt ?? null;
  next.drawSource = official?.source ?? null;
  next.judged = judgeAll(next.tickets, draws, next.now);
  state = next;
  listeners.forEach((fn) => fn());
}

export const getApp = () => state;

export function useApp(): AppState {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getApp);
}

let refreshing: Promise<void> | null = null;

export function refreshDraws(): Promise<void> {
  refreshing ??= (async () => {
    publish({ drawStatus: 'loading' });
    try {
      official = await fetchDraws();
      publish({ drawStatus: 'ok' });
    } catch {
      publish({ drawStatus: 'error' });
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function startApp(): Promise<void> {
  liveQuery(() => db.manualDraws.toArray()).subscribe((rows) => {
    manual = rows;
    publish({});
  });
  liveQuery(() => db.tickets.toArray()).subscribe((tickets) => publish({ tickets, ready: true }));
  official = (await cachedDraws()) ?? official;
  publish({});
  void refreshDraws();

  // 추첨이 끝났는데 결과가 없으면 앱을 다시 열거나 연결이 돌아올 때 확인한다
  const recheck = () => {
    if (document.visibilityState !== 'visible') return;
    if (state.drawStatus === 'error' || state.latestOfficial < lastDrawnRound()) void refreshDraws();
    else publish({});
  };
  document.addEventListener('visibilitychange', recheck);
  window.addEventListener('online', recheck);
  setInterval(() => publish({}), 60_000);
  setInterval(recheck, 10 * 60_000);
}
