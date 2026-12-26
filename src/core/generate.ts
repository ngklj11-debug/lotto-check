/** 번호 자동 생성. 모든 번호를 같은 확률로 뽑으며 과거 출현 횟수는 쓰지 않는다 */
import { contentKey } from './lotto';

export const MAX_INCLUDE = 5;

/** 0 이상 max 미만의 치우침 없는 난수 */
function randomBelow(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= limit);
  return buffer[0] % max;
}

/** 포함 번호는 반드시 넣고 제외 번호는 빼고 뽑는다. 뽑을 번호가 모자라면 null */
export function generateGame(include: number[] = [], exclude: number[] = []): number[] | null {
  const picked = [...new Set(include)];
  const pool = Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !picked.includes(n) && !exclude.includes(n));
  if (picked.length > 6 || pool.length < 6 - picked.length) return null;
  while (picked.length < 6) picked.push(...pool.splice(randomBelow(pool.length), 1));
  return picked.sort((a, b) => a - b);
}

/** 서로 다른 게임을 count개까지 만든다. 조건이 좁으면 더 적을 수 있다 */
export function generateGames(count: number, include: number[] = [], exclude: number[] = []): number[][] {
  const games = new Map<string, number[]>();
  for (let tries = 0; games.size < count && tries < count * 100; tries++) {
    const numbers = generateGame(include, exclude);
    if (!numbers) break;
    games.set(contentKey(0, [{ numbers }]), numbers);
  }
  return [...games.values()];
}
