import { describe, expect, it } from 'vitest';
import { claimDeadline, drawDate, estimateTax, isPlausibleRound, judge, lastDrawnRound, matchGame, numberIssues, upcomingRound, type Draw } from '../../src/core/lotto';

const draw: Draw = { round: 1255, numbers: [4, 14, 16, 23, 31, 45], bonus: 27, prizes: [2038660849, 65162676, 1456484, 50000, 5000], winners: [14, 73, 3266, 165982, 2604574] };
const at = (s: string) => Date.parse(`${s}+09:00`);

describe('회차와 추첨일', () => {
  it('회차에서 추첨일을 계산한다', () => {
    expect(drawDate(1)).toBe('2002-12-07');
    expect(drawDate(1255)).toBe('2026-12-19');
    expect(claimDeadline(1255)).toBe('2027-12-20');
  });
  it('토요일 20:35를 기준으로 회차가 바뀐다', () => {
    expect(upcomingRound(at('2026-12-19T20:34:59'))).toBe(1255);
    expect(upcomingRound(at('2026-12-19T20:35:00'))).toBe(1256);
    expect(lastDrawnRound(at('2026-12-19T20:35:00'))).toBe(1255);
  });
  it('너무 먼 미래 회차는 거부한다', () => {
    const now = at('2026-12-19T12:00:00');
    expect(isPlausibleRound(1256, now)).toBe(true);
    expect(isPlausibleRound(1257, now)).toBe(false);
    expect(isPlausibleRound(0, now)).toBe(false);
  });
});

describe('당첨 판정', () => {
  it.each([
    [[4, 14, 16, 23, 31, 45], 1, 2038660849],
    [[4, 14, 16, 23, 27, 31], 2, 65162676],
    [[4, 14, 16, 23, 31, 44], 3, 1456484],
    [[4, 14, 16, 23, 30, 44], 4, 50000],
    [[4, 14, 16, 22, 30, 44], 5, 5000],
    [[4, 14, 17, 22, 30, 44], 0, 0],
    [[1, 2, 3, 5, 6, 7], 0, 0],
  ])('%j -> %i등', (numbers, rank, prize) => {
    const m = matchGame(numbers, draw);
    expect(m.rank).toBe(rank);
    expect(m.prize).toBe(prize);
  });
  it('보너스 번호는 5개가 맞았을 때만 등수에 영향을 준다', () => {
    expect(matchGame([4, 14, 16, 23, 27, 44], draw).rank).toBe(4);
    expect(matchGame([4, 14, 16, 27, 40, 44], draw).rank).toBe(5);
    expect(matchGame([4, 14, 27, 40, 41, 44], draw)).toMatchObject({ rank: 0, bonusHit: true });
  });
  it('금액 집계 전이면 정액 등수만 금액을 안다', () => {
    const early = { ...draw, prizes: Array(5).fill(null) };
    expect(matchGame([4, 14, 16, 23, 31, 45], early).prize).toBeNull();
    expect(matchGame([4, 14, 16, 23, 30, 44], early).prize).toBe(50000);
    expect(matchGame([4, 14, 16, 22, 30, 44], early).prize).toBe(5000);
  });
  it('추첨 전, 확인 중, 결과로 상태가 바뀐다', () => {
    const games = [{ numbers: [1, 2, 3, 5, 6, 7], mode: 'auto' as const }];
    expect(judge(1255, games, undefined, at('2026-12-19T20:34:00')).state).toBe('pending');
    expect(judge(1255, games, undefined, at('2026-12-19T20:36:00')).state).toBe('checking');
    expect(judge(1255, games, draw).state).toBe('lost');
    expect(judge(1255, [...games, { numbers: draw.numbers, mode: 'auto' }], draw)).toMatchObject({ state: 'won', bestRank: 1 });
  });
});

it('번호 누락, 범위 초과, 중복을 칸별로 구분한다', () => {
  expect(numberIssues([1, 1, null, 46, 0, 7])).toEqual(['duplicate', 'duplicate', 'missing', 'range', 'range', null]);
  expect(numberIssues([1, 2, 3, 4, 5])).toEqual([null, null, null, null, null, 'missing']);
});

it('세금은 200만원 초과 22%, 3억원 초과분 33%', () => {
  expect(estimateTax(2_000_000)).toBe(0);
  expect(estimateTax(100_000_000)).toBe(22_000_000);
  expect(estimateTax(1_000_000_000)).toBe(66_000_000 + 231_000_000);
});
