import { describe, expect, it } from 'vitest';
import { decideCell, findAmount, findRound, flagDisorder, parseGameLine, parseOcr, wordInCell } from '../../src/scan/ocrParse';

const line = (text: string, confidence = 95) => text.split(' ').map((t) => ({ text: t, confidence }));
const now = Date.parse('2026-12-27T00:00:00+09:00');

describe('번호 줄 해석', () => {
  it('구분과 번호를 읽는다', () => {
    expect(parseGameLine(line('A 자동 04 14 16 23 31 45'))).toMatchObject({ mode: 'auto', numbers: [4, 14, 16, 23, 31, 45], uncertain: Array(6).fill(false) });
    expect(parseGameLine(line('C 수 동 01 07 12 23 31 45'))?.mode).toBe('manual');
    expect(parseGameLine(line('D 반자동 04 14 16 23 27 31'))?.mode).toBe('semi');
  });
  it('붙어 읽힌 숫자를 두 자리씩 나눈다', () => {
    expect(parseGameLine(line('A 자동 0414 16 2331 45'))?.numbers).toEqual([4, 14, 16, 23, 31, 45]);
  });
  it('낮은 신뢰도, 비슷한 글자, 잘못된 순서를 불확실로 표시한다', () => {
    expect(parseGameLine(line('A 자동 04 14 16 23 31 45', 40))?.uncertain).toEqual(Array(6).fill(true));
    expect(parseGameLine(line('A 자동 O4 14 16 23 31 45'))).toMatchObject({ numbers: [4, 14, 16, 23, 31, 45], uncertain: [true, false, false, false, false, false] });
    expect(parseGameLine(line('A 자동 04 14 11 23 31 45'))?.uncertain).toEqual([false, true, true, false, false, false]);
  });
  it('범위를 넘거나 빠진 번호는 비워 둔다', () => {
    expect(parseGameLine(line('A 자동 04 14 16 23 31 95'))?.numbers).toEqual([4, 14, 16, 23, 31, null]);
    expect(parseGameLine(line('A 자동 04 14 16 23 31'))?.numbers).toEqual([4, 14, 16, 23, 31, null]);
  });
  it('날짜, 고유번호, 금액 줄은 게임이 아니다', () => {
    for (const t of ['추 첨 일 : 2026/12/19 (토)', '00000 00000 00000 00000', '금액 ₩5,000', '61234 51234 12345 12345 12345']) expect(parseGameLine(line(t))).toBeNull();
  });
});

describe('회차와 금액', () => {
  it('인쇄된 회차와 추첨일이 같으면 확정한다', () => {
    expect(findRound(['제 1255 회', '추 첨 일 : 2026/12/19 (토)'], now)).toEqual({ round: 1255, uncertain: false });
    expect(findRound(['제 1255 회'], now)).toEqual({ round: 1255, uncertain: true });
    expect(findRound(['추첨일 2026/12/19'], now).round).toBe(1255);
    expect(findRound(['아무 글자'], now).round).toBeNull();
  });
  it('구매금액을 읽는다', () => {
    expect(findAmount(['금액 ₩5,000'])).toBe(5000);
    expect(findAmount(['금 액 3000'])).toBe(3000);
    expect(findAmount(['04 14 16'])).toBeNull();
  });
  it('용지 전체를 해석한다', () => {
    const d = parseOcr(['제 1255 회', '추첨일 2026/12/19', 'A 자동 04 14 16 23 31 45', 'B 수동 01 07 12 23 31 45', '금액 ₩2,000'].map((t) => line(t)), now);
    expect(d).toMatchObject({ round: 1255, roundUncertain: false, amount: 2000 });
    expect(d.games).toHaveLength(2);
  });
});

describe('칸별 확인', () => {
  it('앞 칸을 놓쳐도 뒤 번호가 밀리지 않는다', () => {
    const word = (text: string, x0: number) => ({ text, confidence: 90, box: { x0, y0: 10, x1: x0 + 30, y1: 30 } });
    const lines = [[word('1', 100), word('27', 200), word('28', 300)]];
    const cell = (x0: number) => ({ x0: x0 - 5, y0: 8, x1: x0 + 35, y1: 32 });
    expect([100, 200, 300, 400].map((x) => wordInCell(lines, cell(x)))).toEqual([null, 27, 28, null]);
  });
  it('둘 이상 같은 번호만 확정한다', () => {
    const seen = (value: number, confidence = 0.999) => ({ value, confidence });
    expect(decideCell(11, seen(11))).toEqual({ value: 11, uncertain: false });
    expect(decideCell(null, seen(11))).toEqual({ value: 11, uncertain: false });
    expect(decideCell(null, seen(11, 0.8))).toEqual({ value: 11, uncertain: true });
    expect(decideCell(27, seen(11))).toEqual({ value: 11, uncertain: true });
    expect(decideCell(27, seen(11), '11')).toEqual({ value: 11, uncertain: false });
    expect(decideCell(27, seen(11, 0.5), '27')).toEqual({ value: 27, uncertain: false });
    expect(decideCell(27, null, '')).toEqual({ value: 27, uncertain: true });
    expect(decideCell(null, null, '99')).toEqual({ value: null, uncertain: true });
  });
  it('순서가 어긋난 번호를 불확실로 표시한다', () => {
    expect(flagDisorder({ mode: 'auto', numbers: [27, 27, 28, 29, 36, 39], uncertain: Array(6).fill(false) }).uncertain).toEqual([true, true, false, false, false, false]);
  });
});
