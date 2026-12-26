/** 번호 자동 생성. 방식은 취향일 뿐이며 어떤 방식도 당첨 확률을 바꾸지 않는다 */
import { ballColor, contentKey } from './lotto';

export const MAX_INCLUDE = 5;
/** 자주·적게 나온 번호 방식에서 고르는 후보 수와 참고하는 회차 수 */
export const POOL_SIZE = 20;
export const RECENT_ROUNDS = 100;

export type Method = 'random' | 'balanced' | 'frequent' | 'rare' | 'spread';

export const METHODS: [Method, string, string][] = [
  ['random', '무작위', '1~45번에서 아무 조건 없이 뽑습니다'],
  ['balanced', '고르게', '홀짝과 큰 수·작은 수를 2~4개씩, 번호대를 네 곳 이상 섞습니다'],
  ['frequent', '자주 나온', `최근 ${RECENT_ROUNDS}회에 많이 나온 ${POOL_SIZE}개 번호에서 뽑습니다`],
  ['rare', '적게 나온', `최근 ${RECENT_ROUNDS}회에 적게 나온 ${POOL_SIZE}개 번호에서 뽑습니다`],
  ['spread', '안 겹치게', '게임끼리 같은 번호가 없게 뽑습니다. 포함 번호는 모든 게임에 넣습니다'],
];

export interface GenerateOptions {
  method: Method;
  count: number;
  include?: number[];
  exclude?: number[];
  /** 1~45번의 최근 출현 횟수. 자주·적게 나온 번호 방식에 필요하다 */
  recentCounts?: number[];
}

/** 0 이상 max 미만의 치우침 없는 난수 */
function randomBelow(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= limit);
  return buffer[0] % max;
}

/** 앞에서부터 count개를 무작위로 뽑는다 */
function sample<T>(items: T[], count: number): T[] {
  const list = [...items];
  for (let i = 0; i < count; i++) {
    const j = i + randomBelow(list.length - i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.slice(0, count);
}

/** include에 pool의 번호를 더해 6개를 채운다. 모자라면 null. 필요한 개수만 섞는다 */
function draw(include: number[], pool: number[]): number[] | null {
  const need = 6 - include.length;
  if (need < 0 || pool.length < need) return null;
  return [...include, ...sample(pool, need)].sort((a, b) => a - b);
}

export function isBalanced(numbers: number[]): boolean {
  const odd = numbers.filter((n) => n % 2).length;
  const low = numbers.filter((n) => n <= 22).length;
  return odd >= 2 && odd <= 4 && low >= 2 && low <= 4 && new Set(numbers.map(ballColor)).size >= 4;
}

/** 서로 다른 게임을 count개까지 만든다. 조건이 좁으면 더 적을 수 있다 */
export function generateGames({ method, count, include = [], exclude = [], recentCounts }: GenerateOptions): number[][] {
  let pool = Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !include.includes(n) && !exclude.includes(n));
  if (method === 'frequent' || method === 'rare') {
    if (!recentCounts) return [];
    const sign = method === 'frequent' ? -1 : 1;
    // 횟수가 같은 번호끼리는 섞어서 작은 번호가 유리하지 않게 한다
    pool = sample(pool, pool.length).sort((a, b) => sign * (recentCounts[a - 1] - recentCounts[b - 1])).slice(0, POOL_SIZE);
  }
  const games = new Map<string, number[]>();
  for (let tries = 0; games.size < count && tries < count * 200; tries++) {
    const numbers = draw(include, pool);
    if (!numbers) break;
    if (method === 'balanced' && !isBalanced(numbers)) continue;
    games.set(contentKey(0, [{ numbers }]), numbers);
    if (method === 'spread') pool = pool.filter((n) => !numbers.includes(n));
  }
  return [...games.values()];
}
