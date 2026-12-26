// 공개 당첨번호를 받아 public/data/draws.json 을 갱신한다. (GitHub Actions에서 실행)
// 1순위: 동행복권 공개 회차 조회, 2순위: smok95/lotto 공개 JSON
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const OUTPUT = new URL('../public/data/draws.json', import.meta.url);
const SOURCES = [
  { name: 'dhlottery.co.kr', url: 'https://www.dhlottery.co.kr/lt645/selectPstLt645Info.do?srchLtEpsd=all', normalize: fromOfficial },
  { name: 'github.com/smok95/lotto', url: 'https://raw.githubusercontent.com/smok95/lotto/main/results/all.json', normalize: fromMirror },
];
const FIRST_DRAW = Date.UTC(2002, 11, 7);
const WEEK = 604_800_000;

export function fromOfficial(payload) {
  const list = payload?.data?.list;
  if (!Array.isArray(list)) throw new Error('응답에 회차 목록이 없음');
  return list.map((r) => ({
    round: Number(r.ltEpsd),
    date: String(r.ltRflYmd).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'),
    row: [
      ...[1, 2, 3, 4, 5, 6].map((i) => Number(r[`tm${i}WnNo`])),
      Number(r.bnsWnNo),
      ...[1, 2, 3, 4, 5].map((i) => Number(r[`rnk${i}WnAmt`] ?? 0)),
      ...[1, 2, 3, 4, 5].map((i) => Number(r[`rnk${i}WnNope`] ?? 0)),
    ],
  }));
}

export function fromMirror(payload) {
  if (!Array.isArray(payload)) throw new Error('응답이 배열이 아님');
  return payload.map((r) => ({
    round: Number(r.draw_no),
    date: String(r.date).slice(0, 10),
    row: [
      ...r.numbers.map(Number),
      Number(r.bonus_no),
      ...[0, 1, 2, 3, 4].map((i) => Number(r.divisions?.[i]?.prize ?? 0)),
      ...[0, 1, 2, 3, 4].map((i) => Number(r.divisions?.[i]?.winners ?? 0)),
    ],
  }));
}

/** 누락·중복 회차, 날짜, 번호 범위를 모두 확인하고 회차순 행 배열을 돌려준다 */
export function toRows(entries, now = Date.now()) {
  const sorted = [...entries].sort((a, b) => a.round - b.round);
  if (!sorted.length) throw new Error('회차 데이터 없음');
  return sorted.map(({ round, date, row }, index) => {
    const main = row.slice(0, 6);
    const expected = new Date(FIRST_DRAW + index * WEEK).toISOString().slice(0, 10);
    const ok =
      round === index + 1 &&
      date === expected &&
      Date.parse(`${date}T20:35:00+09:00`) <= now &&
      row.length === 17 &&
      row.every((v) => Number.isSafeInteger(v) && v >= 0) &&
      row.slice(0, 7).every((n) => n >= 1 && n <= 45) &&
      new Set(row.slice(0, 7)).size === 7;
    if (!ok) throw new Error(`${index + 1}번째 회차 검증 실패 (round=${round}, date=${date})`);
    return [...main.sort((a, b) => a - b), ...row.slice(6)];
  });
}

/** 기존 파일을 새 데이터로 바꿔도 되는지. 과거 번호가 달라지면 거부한다 */
export function assertCompatible(previous, next) {
  if (next.length < previous.length) throw new Error('기존보다 회차가 적음');
  previous.forEach((row, i) => {
    if (row.slice(0, 7).join() !== next[i].slice(0, 7).join()) throw new Error(`${i + 1}회 번호가 기존과 다름`);
  });
}

async function download({ url, normalize }) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 5000));
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return toRows(normalize(await res.json()));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function main() {
  const previous = await readFile(OUTPUT, 'utf8').then(JSON.parse, () => null);
  const candidates = [];
  for (const source of SOURCES) {
    try {
      const rows = await download(source);
      if (previous) assertCompatible(previous.draws, rows);
      console.log(`${source.name}: ${rows.length}회까지 확인`);
      candidates.push({ source: source.name, rows });
    } catch (error) {
      console.warn(`${source.name}: ${error.message}`);
    }
  }
  if (!candidates.length) throw new Error('사용할 수 있는 당첨번호 출처가 없음. 기존 파일 유지');
  // 두 출처가 겹치는 구간에서 번호가 다르면 중단한다
  if (candidates.length === 2) {
    const [a, b] = candidates.map((c) => c.rows).sort((x, y) => x.length - y.length);
    assertCompatible(a, b);
  }
  const best = candidates.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
  if (previous && JSON.stringify(previous.draws) === JSON.stringify(best.rows)) return console.log('변경 없음');
  const body = `{"version":1,"updatedAt":"${new Date().toISOString()}","source":"${best.source}","draws":[\n${best.rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
  const temp = new URL('draws.json.tmp', OUTPUT);
  await writeFile(temp, body);
  await rename(temp, OUTPUT);
  console.log(`갱신: ${best.rows.length}회 (${best.source})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
