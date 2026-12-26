/** 번호 자동 생성. 방식은 취향일 뿐이며 어떤 방식도 당첨 확률을 바꾸지 않는다 */
import { ballColor, contentKey } from './lotto';

export const MAX_INCLUDE = 5;
/** 자주·적게 나온 번호 방식에서 고르는 후보 수와 참고하는 회차 수 */
export const POOL_SIZE = 20;
export const RECENT_ROUNDS = 100;
/** 6개 번호 합의 최솟값(1~6)과 최댓값(40~45) */
export const SUM_MIN = 21;
export const SUM_MAX = 255;
/** 조건에 맞는 새 게임을 찾는 최대 시도 횟수 */
const MAX_TRIES = 5000;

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
  /** 홀수 개수(0~6). 정하면 고르게 방식의 홀짝 기준 대신 쓴다 */
  odd?: number;
  /** 6개 번호의 합 범위. 양 끝을 포함한다 */
  sum?: [number, number];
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

/**
 * 홀수 개수와 합계 조건에 맞는 게임을 뽑는 함수를 만든다.
 * 남은 조합 수를 세어 그 비율대로 번호를 정하므로, 조건에 맞는 모든 조합이 같은 확률로 나오고 불가능하면 null이다
 */
function conditionalDraw(include: number[], pool: number[], odd: number | undefined, [min, max]: [number, number]): () => number[] | null {
  const WIDTH = 7 * 7 * (SUM_MAX + 1);
  const memo = new Int32Array((pool.length + 1) * WIDTH).fill(-1);
  const ways = (i: number, need: number, odds: number, sum: number): number => {
    if (sum > max) return 0;
    if (need === 0) return sum >= min && (odd === undefined || odds === odd) ? 1 : 0;
    if (pool.length - i < need) return 0;
    const key = i * WIDTH + (need * 7 + odds) * (SUM_MAX + 1) + sum;
    if (memo[key] < 0) memo[key] = ways(i + 1, need - 1, odds + (pool[i] % 2), sum + pool[i]) + ways(i + 1, need, odds, sum);
    return memo[key];
  };
  const startOdds = include.filter((n) => n % 2).length;
  const startSum = include.reduce((a, b) => a + b, 0);
  return () => {
    const numbers = [...include];
    let [odds, sum] = [startOdds, startSum];
    if (!ways(0, 6 - numbers.length, odds, sum)) return null;
    for (let i = 0; numbers.length < 6; i++) {
      const n = pool[i];
      const taken = ways(i + 1, 5 - numbers.length, odds + (n % 2), sum + n);
      if (randomBelow(ways(i, 6 - numbers.length, odds, sum)) >= taken) continue;
      numbers.push(n);
      odds += n % 2;
      sum += n;
    }
    return numbers.sort((a, b) => a - b);
  };
}

/** anyOdd이면 홀짝은 보지 않는다 */
export function isBalanced(numbers: number[], anyOdd = false): boolean {
  const odd = numbers.filter((n) => n % 2).length;
  const low = numbers.filter((n) => n <= 22).length;
  return (anyOdd || (odd >= 2 && odd <= 4)) && low >= 2 && low <= 4 && new Set(numbers.map(ballColor)).size >= 4;
}

/** 서로 다른 게임을 count개까지 만든다. 조건이 좁으면 더 적을 수 있다 */
export function generateGames({ method, count, include = [], exclude = [], recentCounts, odd, sum }: GenerateOptions): number[][] {
  let pool = Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !include.includes(n) && !exclude.includes(n));
  if (method === 'frequent' || method === 'rare') {
    if (!recentCounts) return [];
    const sign = method === 'frequent' ? -1 : 1;
    // 횟수가 같은 번호끼리는 섞어서 작은 번호가 유리하지 않게 한다
    pool = sample(pool, pool.length).sort((a, b) => sign * (recentCounts[a - 1] - recentCounts[b - 1])).slice(0, POOL_SIZE);
  }
  const drawer = () => (odd === undefined && !sum ? () => draw(include, pool) : conditionalDraw(include, pool, odd, sum ?? [SUM_MIN, SUM_MAX]));
  let next = drawer();
  const games = new Map<string, number[]>();
  for (let tries = 0; games.size < count && tries < MAX_TRIES; tries++) {
    const numbers = next();
    if (!numbers) break;
    if (method === 'balanced' && !isBalanced(numbers, odd !== undefined)) continue;
    games.set(contentKey(0, [{ numbers }]), numbers);
    if (method === 'spread') {
      pool = pool.filter((n) => !numbers.includes(n));
      next = drawer();
    }
  }
  return [...games.values()];
}
