/** 추첨 결과 알림. 서버가 없으므로 앱 설치 후 브라우저의 주기적 백그라운드 동기화에 의존한다 */
import { judgeAll, summarize } from '../core/stats';
import { cachedDraws } from './drawSource';
import { db } from './db';

export const SYNC_TAG = 'check-draw';
const SEEN_KEY = 'announcedRound';

export type NotifySupport = 'ok' | 'install-needed' | 'unsupported';

export function notifySupport(): NotifySupport {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (!('periodicSync' in ServiceWorkerRegistration.prototype)) return 'unsupported';
  return matchMedia('(display-mode: standalone)').matches ? 'ok' : 'install-needed';
}

export async function enableNotify(): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  try {
    const registration = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & { periodicSync: { register(tag: string, options: { minInterval: number }): Promise<void> } };
    await registration.periodicSync.register(SYNC_TAG, { minInterval: 6 * 3_600_000 });
    return true;
  } catch {
    return false;
  }
}

export async function disableNotify(): Promise<void> {
  const registration = (await navigator.serviceWorker?.getRegistration()) as (ServiceWorkerRegistration & { periodicSync?: { unregister(tag: string): Promise<void> } }) | undefined;
  await registration?.periodicSync?.unregister(SYNC_TAG).catch(() => {});
}

/** 최신 회차를 산 적이 있고 아직 알리지 않았다면 알림 문구를 돌려준다 */
export async function nextAnnouncement(): Promise<{ round: number; body: string } | null> {
  const snapshot = await cachedDraws();
  const latest = snapshot?.draws.at(-1);
  if (!latest) return null;
  const seen = Number((await db.meta.get(SEEN_KEY))?.value ?? 0);
  if (latest.round <= seen) return null;
  const tickets = await db.tickets.where('round').equals(latest.round).toArray();
  if (!tickets.length) return null;
  const sum = summarize(judgeAll(tickets, new Map([[latest.round, latest]])));
  const best = ([1, 2, 3, 4, 5] as const).find((r) => sum.rankCounts[r]);
  const body = best ? `${best}등 ${sum.rankCounts[best]}게임이 있습니다. 앱에서 확인하세요` : `${tickets.length}장 모두 낙첨입니다`;
  return { round: latest.round, body };
}

export async function markAnnounced(round: number): Promise<void> {
  await db.meta.put({ key: SEEN_KEY, value: round });
}
