import { describe, expect, it } from 'vitest';
import { parseQr } from '../../src/core/qr';

const now = Date.parse('2026-12-27T00:00:00+09:00');
const parse = (s: string) => parseQr(s, now);
const NONE = 'n000000000000';
const value = `1255q041416233145m010712233145s041416232731${NONE}${NONE}0123456789`;

describe('용지 QR', () => {
  it('회차, 번호, 구분, 고유 숫자를 읽는다', () => {
    const r = parse(`http://m.dhlottery.co.kr/?v=${value}`);
    expect(r).toEqual({
      ok: true,
      ticket: {
        round: 1255,
        serial: '0123456789',
        games: [
          { mode: 'auto', numbers: [4, 14, 16, 23, 31, 45] },
          { mode: 'manual', numbers: [1, 7, 12, 23, 31, 45] },
          { mode: 'semi', numbers: [4, 14, 16, 23, 27, 31] },
        ],
      },
    });
  });
  it('다른 공식 주소와 18자리 고유 숫자도 읽는다', () => {
    expect(parse(`https://qr.dhlottery.co.kr/?v=${value}`).ok).toBe(true);
    expect(parse(`${value}12345678`).ok).toBe(true);
  });
  it.each([
    ['다른 사이트', `https://evil.example/?v=${value}`],
    ['비슷한 주소', `https://qr.dhlottery.co.kr.evil.example/?v=${value}`],
    ['계정이 든 주소', `https://a@qr.dhlottery.co.kr/?v=${value}`],
    ['스크립트 주소', 'javascript:alert(1)'],
    ['연금복권', 'http://m.dhlottery.co.kr/?v=pd120241s123456'],
    ['빈 값', ''],
    ['지나치게 긴 값', '1'.repeat(5000)],
  ])('%s는 복권 QR이 아니다', (_, text) => expect(parse(text)).toEqual({ ok: false, reason: 'not-lotto' }));
  it.each([
    ['범위 초과', '1255q461416233145'],
    ['번호 중복', '1255q040416233145'],
    ['0번', '1255q001416233145'],
    ['미래 회차', '1300q041416233145'],
    ['게임 없음', `1255${NONE}`],
    ['잘린 값', '1255q0414162331'],
  ])('%s은 훼손으로 본다', (_, text) => expect(parse(text)).toEqual({ ok: false, reason: 'broken' }));
});
