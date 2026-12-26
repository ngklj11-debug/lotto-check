/** 당첨번호 파일(data/draws.json) 형식과 검증 */
import { isValidGame, isValidNumber, type Draw } from './lotto';

/** [번호 6개, 보너스, 1~5등 당첨금, 1~5등 당첨 수]. 배열 순서가 곧 회차(1회부터) */
export type DrawRow = number[];
export interface DrawFile {
  version: 1;
  updatedAt: string;
  source: string;
  draws: DrawRow[];
}

const ROW_LENGTH = 17;

export function parseDrawFile(input: unknown): Draw[] {
  const file = input as Partial<DrawFile> | null;
  if (!file || file.version !== 1 || !Array.isArray(file.draws) || !file.draws.length) throw new Error('당첨번호 파일 형식이 다릅니다');
  return file.draws.map((row, index) => {
    const round = index + 1;
    if (!Array.isArray(row) || row.length !== ROW_LENGTH || row.some((v) => !Number.isSafeInteger(v) || v < 0)) throw new Error(`${round}회 당첨번호가 올바르지 않습니다`);
    const numbers = row.slice(0, 6);
    const bonus = row[6];
    if (!isValidGame(numbers) || !isValidNumber(bonus) || numbers.includes(bonus)) throw new Error(`${round}회 당첨번호가 올바르지 않습니다`);
    const winners = row.slice(12, 17);
    const settled = winners.some((w) => w > 0);
    return { round, numbers, bonus, prizes: settled ? row.slice(7, 12) : Array(5).fill(null), winners: settled ? winners : Array(5).fill(null) };
  });
}
