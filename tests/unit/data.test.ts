import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseBackup } from '../../src/core/backup';
import { toCsv } from '../../src/core/csv';
import { parseDrawFile } from '../../src/core/draws';
import { generateGames, isBalanced, METHODS, POOL_SIZE } from '../../src/core/generate';
import { drawDate, isValidGame } from '../../src/core/lotto';
import { bucketize, judgeAll, numberFrequency, summarize } from '../../src/core/stats';
import { createTicket, type TicketDraft } from '../../src/core/ticket';
import { db } from '../../src/data/db';
import { cachedDraws, fetchDraws } from '../../src/data/drawSource';
import { nextAnnouncement, markAnnounced } from '../../src/data/notify';
import { addTicket, clearAll, deleteTicket, exportBackup, restoreBackup } from '../../src/data/repo';
// @ts-expect-error 타입 선언이 없는 Node 스크립트
import { assertCompatible, fromMirror, fromOfficial, toRows } from '../../scripts/update-draws.mjs';

const file = JSON.parse(readFileSync(new URL('../../public/data/draws.json', import.meta.url), 'utf8'));
const draws = new Map(parseDrawFile(file).map((d) => [d.round, d]));
const now = Date.parse('2026-12-27T00:00:00+09:00');

const draft = (round: number, rows: number[][], serial: string | null = null): TicketDraft => ({ round, games: rows.map((numbers) => ({ numbers, mode: 'auto' })), amount: rows.length * 1000, source: 'qr', serial });
const WIN = [4, 14, 16, 23, 31, 45];
const FIFTH = [4, 14, 16, 22, 30, 44];
const LOSE = [1, 2, 3, 5, 6, 7];

beforeEach(async () => {
  await clearAll();
  await db.meta.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('중복 등록', () => {
  it('같은 용지는 다시 저장하지 않는다', async () => {
    expect(await addTicket(draft(1255, [WIN], '111'), null)).not.toBeNull();
    expect(await addTicket(draft(1255, [WIN], '111'), null, true)).toBeNull();
    expect(await db.tickets.count()).toBe(1);
  });
  it('번호가 같아도 고유 숫자가 다르면 다른 용지다', async () => {
    await addTicket(draft(1255, [WIN], '111'), null);
    expect(await addTicket(draft(1255, [WIN], '222'), null)).not.toBeNull();
  });
  it('고유 숫자를 모르면 확인을 받아야 저장한다', async () => {
    await addTicket(draft(1255, [WIN, LOSE], '111'), null);
    const same = draft(1255, [LOSE, WIN]);
    expect(await addTicket(same, null)).toBeNull();
    expect(await addTicket(same, null, true)).not.toBeNull();
  });
});

describe('통계', () => {
  const tickets = [draft(1255, [WIN, FIFTH]), draft(1254, [LOSE]), draft(1240, [LOSE]), draft(1257, [LOSE])].map((d) => createTicket(d, null));
  const items = judgeAll(tickets, draws, now);
  it('추첨 전 복권은 손익에서 뺀다', () => {
    const s = summarize(items);
    expect(s.spent).toBe(5000);
    expect(s.settledSpent).toBe(4000);
    expect(s.won).toBe(2038660849 + 5000);
    expect(s.net).toBe(2038665849 - 4000);
    expect(s.roi).toBeCloseTo((2038661849 / 4000) * 100);
    expect(s.waiting).toBe(1);
    expect(s.unclaimed).toBe(1);
    expect(s.rankCounts).toEqual({ 1: 1, 2: 0, 3: 0, 4: 0, 5: 1 });
    expect(s.lostGames).toBe(2);
  });
  it('기록이 없으면 수익률도 없다', () => expect(summarize([]).roi).toBeNull());
  it('주간, 월간, 연간으로 묶는다', () => {
    expect(bucketize(items, 'week').map((b) => b.label)).toEqual(['1240회', '1254회', '1255회', '1257회']);
    expect(bucketize(items, 'month').map((b) => [b.key, b.spent])).toEqual([['2026-09', 1000], ['2026-12', 3000], ['2027-01', 1000]]);
    expect(bucketize(items, 'year').map((b) => b.key)).toEqual(['2026', '2027']);
  });
  it('번호 출현 횟수를 센다', () => {
    const f = numberFrequency([[1, 2, 3, 4, 5, 6], [1, 7, 8, 9, 10, 45]]);
    expect(f[0]).toBe(2);
    expect(f[44]).toBe(1);
    expect(f.reduce((a, b) => a + b)).toBe(12);
  });
  it('CSV는 게임마다 한 줄이고 금액은 복권당 한 번만 적는다', () => {
    const rows = toCsv(items).split('\r\n');
    expect(rows[0].startsWith('\uFEFF회차')).toBe(true);
    expect(rows[1]).toBe('1255,2026-12-19,A,자동,4,14,16,23,31,45,당첨,1등,2038660849,2000,미수령');
    expect(rows[2]).toBe('1255,2026-12-19,B,자동,4,14,16,22,30,44,당첨,5등,5000,,미수령');
  });
});

describe('백업과 복원', () => {
  it('복원하면 원래 데이터와 같다', async () => {
    await addTicket(draft(1255, [WIN, LOSE], '111'), null);
    await addTicket(draft(1254, [LOSE], '222'), null);
    await db.manualDraws.put({ round: 1256, numbers: [1, 2, 3, 4, 5, 6], bonus: 7 });
    const pick = { id: 'p1', createdAt: 1, games: [[1, 2, 3, 4, 5, 6]] };
    await db.picks.put(pick);
    const before = await db.tickets.orderBy('id').toArray();
    const text = await exportBackup(false);
    await clearAll();
    expect(await restoreBackup(parseBackup(text), 'merge')).toEqual({ added: 2, existing: 0 });
    expect(await db.tickets.orderBy('id').toArray()).toEqual(before);
    expect(await db.manualDraws.count()).toBe(1);
    expect(await db.picks.toArray()).toEqual([pick]);
    expect(await restoreBackup(parseBackup(text), 'merge')).toEqual({ added: 0, existing: 2 });
  });
  it('교체는 지금 기록을 지우고, 추가는 남긴다', async () => {
    await addTicket(draft(1255, [WIN], '111'), null);
    const text = await exportBackup(false);
    await clearAll();
    await addTicket(draft(1254, [LOSE], '222'), null);
    await restoreBackup(parseBackup(text), 'merge');
    expect(await db.tickets.count()).toBe(2);
    await restoreBackup(parseBackup(text), 'replace');
    expect((await db.tickets.toArray()).map((t) => t.round)).toEqual([1255]);
  });
  it('번호 저장 기능이 없던 1.0.0 백업도 읽는다', () => {
    expect(parseBackup('{"app":"lotto-check","version":1,"tickets":[],"manualDraws":[],"photos":[]}')).toMatchObject({ picks: [], skipped: 0 });
  });
  it('다른 파일과 깨진 항목을 거른다', () => {
    expect(() => parseBackup('{')).toThrow('읽을 수 없습니다');
    expect(() => parseBackup('null')).toThrow('이 앱에서 만든');
    expect(() => parseBackup('{"app":"lotto-check","version":9,"tickets":[]}')).toThrow('최신 버전');
    const bad = { id: 'x', round: 1255, amount: 1000, source: 'qr', games: [{ mode: 'auto', numbers: [1, 2, 3, 4, 5, 99] }] };
    const parsed = parseBackup(JSON.stringify({ app: 'lotto-check', version: 1, tickets: [bad, null, { ...bad, id: '<img>' }], photos: [{ id: 'p', data: 'javascript:1' }] }));
    expect(parsed).toMatchObject({ tickets: [], photos: [], skipped: 4 });
  });
});

it('복권을 지우면 사진도 지운다', async () => {
  const t = await addTicket(draft(1255, [WIN]), new Blob(['x']));
  expect(await db.photos.count()).toBe(1);
  await deleteTicket(t!);
  expect(await db.photos.count()).toBe(0);
});

describe('당첨번호 받기', () => {
  const ok = () => new Response(JSON.stringify(file));
  it('실패하면 다시 시도한다', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Response('', { status: 503 })).mockImplementation(async () => ok());
    vi.stubGlobal('fetch', fetch);
    expect((await fetchDraws([0, 1, 1])).draws.length).toBe(file.draws.length);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect((await cachedDraws())?.draws.length).toBe(file.draws.length);
  });
  it('끝까지 실패하면 오류를 내고, 깨진 파일은 저장하지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"version":1,"draws":[[1,2]]}')));
    await expect(fetchDraws([0, 1])).rejects.toThrow();
    expect(await cachedDraws()).toBeNull();
  });
  it('산 회차만 한 번 알린다', async () => {
    const last = file.draws.length;
    vi.stubGlobal('fetch', vi.fn(async () => ok()));
    await fetchDraws([0]);
    expect(await nextAnnouncement()).toBeNull();
    await addTicket(draft(last, [file.draws[last - 1].slice(0, 6)]), null);
    expect(await nextAnnouncement()).toMatchObject({ round: last, body: expect.stringContaining('1등 1게임') });
    await markAnnounced(last);
    expect(await nextAnnouncement()).toBeNull();
  });
});

describe('당첨번호 수집 스크립트', () => {
  const official = { ltEpsd: 1, ltRflYmd: '20021207', tm1WnNo: 10, tm2WnNo: 23, tm3WnNo: 29, tm4WnNo: 33, tm5WnNo: 37, tm6WnNo: 40, bnsWnNo: 16, rnk1WnAmt: 0, rnk2WnAmt: 143934100, rnk3WnAmt: 5140500, rnk4WnAmt: 113400, rnk5WnAmt: 10000, rnk1WnNope: 0, rnk2WnNope: 1, rnk3WnNope: 28, rnk4WnNope: 2537, rnk5WnNope: 40155 };
  it('공식 응답과 보조 출처를 같은 형식으로 바꾼다', () => {
    const mirror = { draw_no: 1, numbers: [10, 23, 29, 33, 37, 40], bonus_no: 16, date: '2002-12-07T00:00:00Z', divisions: [{}, { prize: 143934100, winners: 1 }, { prize: 5140500, winners: 28 }, { prize: 113400, winners: 2537 }, { prize: 10000, winners: 40155 }] };
    expect(toRows(fromOfficial({ data: { list: [official] } }))).toEqual(toRows(fromMirror([mirror])));
    expect(toRows(fromMirror([mirror]))[0]).toEqual(file.draws[0]);
  });
  it('잘못된 응답과 과거 번호 변경을 거부한다', () => {
    expect(() => fromOfficial({ message: 'blocked' })).toThrow();
    expect(() => toRows(fromOfficial({ data: { list: [{ ...official, ltEpsd: 2 }] } }))).toThrow();
    expect(() => toRows(fromOfficial({ data: { list: [{ ...official, bnsWnNo: 10 }] } }))).toThrow();
    expect(() => toRows(fromOfficial({ data: { list: [official] } }), Date.parse('2002-12-07T20:00:00+09:00'))).toThrow();
    expect(() => assertCompatible([[1, 2, 3, 4, 5, 6, 7]], [[1, 2, 3, 4, 5, 8, 7]])).toThrow();
    expect(() => assertCompatible([[1], [2]], [[1]])).toThrow();
  });
  it('저장소의 당첨번호 파일이 빠짐없이 유효하다', () => {
    expect(draws.size).toBeGreaterThanOrEqual(1255);
    expect(draws.get(1255)).toMatchObject({ numbers: WIN, bonus: 27 });
    expect(drawDate(draws.size) <= new Date().toISOString().slice(0, 10)).toBe(true);
  });
});

describe('번호 생성', () => {
  const counts = numberFrequency([...draws.values()].slice(-100).map((d) => d.numbers));
  const make = (o: Partial<Parameters<typeof generateGames>[0]> = {}) => generateGames({ method: 'random', count: 5, recentCounts: counts, ...o });
  const without = (keep: number[]) => Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !keep.includes(n));

  it.each(METHODS.map(([m]) => m))('%s: 유효한 서로 다른 5게임을 만들고 포함·제외를 지킨다', (method) => {
    for (let i = 0; i < 200; i++) {
      const plain = make({ method });
      expect(plain).toHaveLength(5);
      expect(plain.every(isValidGame)).toBe(true);
      expect(new Set(plain.map(String)).size).toBe(5);
      for (const g of make({ method, include: [3, 44], exclude: [7, 8, 9] })) {
        expect(g).toEqual(expect.arrayContaining([3, 44]));
        expect(g.some((n) => [7, 8, 9].includes(n))).toBe(false);
      }
    }
  });
  it('고르게: 홀짝, 크기, 번호대를 섞는다', () => {
    expect(isBalanced([1, 2, 3, 4, 5, 6])).toBe(false);
    expect(isBalanced([1, 3, 15, 27, 33, 45])).toBe(false);
    expect(isBalanced([4, 11, 18, 27, 36, 43])).toBe(true);
    for (let i = 0; i < 200; i++) expect(make({ method: 'balanced' }).every((g) => isBalanced(g))).toBe(true);
  });
  it.each([['frequent', -1], ['rare', 1]] as const)('%s: 후보 20개 밖의 번호를 쓰지 않는다', (method, sign) => {
    const limit = [...counts].sort((a, b) => sign * (a - b))[POOL_SIZE - 1];
    for (let i = 0; i < 200; i++) for (const n of make({ method }).flat()) expect(sign * (counts[n - 1] - limit)).toBeLessThanOrEqual(0);
  });
  it('안 겹치게: 5게임 30개 번호가 모두 다르고, 모자라면 덜 만든다', () => {
    expect(new Set(make({ method: 'spread' }).flat()).size).toBe(30);
    expect(make({ method: 'spread', exclude: without([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) })).toHaveLength(2);
  });
  it('조건이 좁으면 가능한 만큼만, 불가능하면 만들지 않는다', () => {
    expect(make({ exclude: without([1, 2, 3, 4, 5, 6]) })).toEqual([[1, 2, 3, 4, 5, 6]]);
    expect(make({ exclude: without([1, 2, 3, 4, 5]) })).toEqual([]);
    expect(make({ method: 'balanced', include: [1, 3, 5, 7, 9] })).toEqual([]);
    expect(make({ method: 'frequent', recentCounts: undefined })).toEqual([]);
  });
  const oddOf = (g: number[]) => g.filter((n) => n % 2).length;
  const sumOf = (g: number[]) => g.reduce((a, b) => a + b, 0);
  it.each(METHODS.map(([m]) => m))('%s: 홀짝과 합계 조건을 지킨다', (method) => {
    for (const odd of [2, 3, 4]) {
      const made = make({ method, odd, sum: [100, 170], include: [10] });
      expect(made.length).toBeGreaterThan(0);
      for (const g of made) {
        expect(isValidGame(g)).toBe(true);
        expect(g).toContain(10);
        expect(oddOf(g)).toBe(odd);
        expect(sumOf(g)).toBeGreaterThanOrEqual(100);
        expect(sumOf(g)).toBeLessThanOrEqual(170);
      }
    }
  });
  it('홀짝 조건은 0개부터 6개까지 쓰고, 고르게 방식에서도 우선한다', () => {
    for (let odd = 0; odd <= 6; odd++) {
      for (const method of ['random', 'balanced'] as const) {
        const made = make({ method, odd });
        expect(made).toHaveLength(5);
        expect(made.every((g) => oddOf(g) === odd)).toBe(true);
      }
    }
  });
  it('합계의 양 끝은 가능한 조합만 만들고, 맞는 조합이 없으면 만들지 않는다', () => {
    expect(make({ sum: [21, 21] })).toEqual([[1, 2, 3, 4, 5, 6]]);
    expect(make({ sum: [255, 255] })).toEqual([[40, 41, 42, 43, 44, 45]]);
    expect(make({ sum: [21, 21], odd: 2 })).toEqual([]);
    expect(make({ odd: 0, include: [1] })).toEqual([]);
  });
  it('조건에 맞는 모든 조합이 고르게 나온다', () => {
    const pool = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const all: string[] = [];
    for (let bits = 0; bits < 1024; bits++) {
      const g = pool.filter((_, i) => bits & (1 << i));
      if (g.length === 6 && oddOf(g) === 3 && sumOf(g) >= 30 && sumOf(g) <= 34) all.push(String(g));
    }
    const seen = new Map<string, number>();
    const rounds = all.length * 100;
    for (let i = 0; i < rounds; i++) {
      const [g] = make({ count: 1, exclude: without(pool), odd: 3, sum: [30, 34] });
      seen.set(String(g), (seen.get(String(g)) ?? 0) + 1);
    }
    expect([...seen.keys()].sort()).toEqual(all.sort());
    // 기대값 100, 표준편차 약 10
    for (const c of seen.values()) expect(Math.abs(c - 100)).toBeLessThan(60);
  });
  it('무작위는 번호가 고르게 나온다', () => {
    const f = numberFrequency(Array.from({ length: 9000 }, () => make()).flat());
    // 기대값 6000, 표준편차 약 72. 6배를 넘으면 치우친 것으로 본다
    for (const c of f) expect(Math.abs(c - 6000)).toBeLessThan(432);
  });
});
