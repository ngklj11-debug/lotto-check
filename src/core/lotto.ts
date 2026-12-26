/** 로또 6/45 규칙: 회차·날짜 계산, 번호 검증, 당첨 판정 */

export type GameMode = 'auto' | 'manual' | 'semi' | 'unknown';
export type Rank = 0 | 1 | 2 | 3 | 4 | 5;

export interface Game {
  numbers: number[];
  mode: GameMode;
}

export interface Draw {
  round: number;
  numbers: number[];
  bonus: number;
  /** 1~5등 1인당 당첨금(세전). 집계 전이면 null */
  prizes: (number | null)[];
  /** 1~5등 당첨 게임 수. 집계 전이면 null */
  winners: (number | null)[];
  /** 사용자가 직접 입력한 결과 여부 */
  manual?: boolean;
}

export const MODE_LABEL: Record<GameMode, string> = { auto: '자동', manual: '수동', semi: '반자동', unknown: '구분 없음' };
export const SLOTS = ['A', 'B', 'C', 'D', 'E'] as const;
export const MAX_GAMES = SLOTS.length;

const FIRST_DRAW_UTC = Date.UTC(2002, 11, 7);
const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** 추첨 시각: 토요일 20:35 (한국 시간) */
const DRAW_TIME = 'T20:35:00+09:00';
/** 88회부터 게임당 1,000원에 5등 5,000원 정액, 401회부터 4등 50,000원 정액 */
const PRICE_CHANGE_ROUND = 88;
const FIXED_4TH_ROUND = 401;

export function isValidNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 45;
}

export type NumberIssue = 'missing' | 'range' | 'duplicate';

/** 6칸 번호의 칸별 문제. 문제가 없으면 모두 null */
export function numberIssues(numbers: (number | null)[]): (NumberIssue | null)[] {
  return Array.from({ length: 6 }, (_, i) => {
    const n = numbers[i];
    if (n === null || n === undefined || Number.isNaN(n)) return 'missing';
    if (!isValidNumber(n)) return 'range';
    return numbers.some((other, j) => j !== i && other === n) ? 'duplicate' : null;
  });
}

export function isValidGame(numbers: (number | null)[]): numbers is number[] {
  return numbers.length === 6 && numberIssues(numbers).every((issue) => issue === null);
}

/** 회차의 추첨일 (YYYY-MM-DD, 한국 시간) */
export function drawDate(round: number): string {
  return new Date(FIRST_DRAW_UTC + (round - 1) * WEEK).toISOString().slice(0, 10);
}

export function drawTime(round: number): number {
  return Date.parse(drawDate(round) + DRAW_TIME);
}

/** 지금 구매하면 해당되는 회차 (아직 추첨하지 않은 가장 빠른 회차) */
export function upcomingRound(now = Date.now()): number {
  let round = Math.max(1, Math.floor((now - FIRST_DRAW_UTC) / WEEK) + 1);
  while (drawTime(round) <= now) round += 1;
  return round;
}

/** 추첨이 끝난 가장 최근 회차 */
export function lastDrawnRound(now = Date.now()): number {
  return upcomingRound(now) - 1;
}

/** 용지로 판매될 수 있는 회차인지 (다음 추첨분까지 허용) */
export function isPlausibleRound(round: number | null, now = Date.now()): round is number {
  return round !== null && Number.isInteger(round) && round >= 1 && round <= upcomingRound(now) + 1;
}

export function gamePrice(round: number): number {
  return round >= PRICE_CHANGE_ROUND ? 1000 : 2000;
}

/** 지급기한: 지급 개시일(추첨 다음 날)부터 1년. 휴일이면 다음 영업일로 밀린다 */
export function claimDeadline(round: number): string {
  const [y, m, d] = drawDate(round).split('-').map(Number);
  return new Date(Date.UTC(y + 1, m - 1, d + 1)).toISOString().slice(0, 10);
}

export interface Match {
  hits: number[];
  bonusHit: boolean;
  rank: Rank;
  /** 세전 당첨금. 금액이 아직 집계되지 않았으면 null */
  prize: number | null;
}

export function matchGame(numbers: number[], draw: Draw): Match {
  const hits = numbers.filter((n) => draw.numbers.includes(n));
  const bonusHit = numbers.includes(draw.bonus);
  let rank: Rank = 0;
  if (hits.length === 6) rank = 1;
  else if (hits.length === 5) rank = bonusHit ? 2 : 3;
  else if (hits.length === 4) rank = 4;
  else if (hits.length === 3) rank = 5;
  return { hits, bonusHit, rank, prize: rank === 0 ? 0 : prizeOf(draw, rank) };
}

function prizeOf(draw: Draw, rank: Exclude<Rank, 0>): number | null {
  const known = draw.prizes[rank - 1];
  if (known) return known;
  if (rank === 5 && draw.round >= PRICE_CHANGE_ROUND) return 5000;
  if (rank === 4 && draw.round >= FIXED_4TH_ROUND) return 50_000;
  return null;
}

export type TicketState = 'pending' | 'checking' | 'won' | 'lost';

export interface TicketResult {
  state: TicketState;
  matches: Match[];
  prize: number;
  /** 등수는 정해졌지만 금액이 아직 나오지 않은 게임이 있음 */
  prizeUnknown: boolean;
  bestRank: Rank;
}

/** pending = 추첨 전, checking = 추첨은 끝났지만 당첨번호를 아직 받지 못함 */
export function judge(round: number, games: Game[], draw: Draw | undefined, now = Date.now()): TicketResult {
  if (!draw) {
    return { state: now < drawTime(round) ? 'pending' : 'checking', matches: [], prize: 0, prizeUnknown: false, bestRank: 0 };
  }
  const matches = games.map((game) => matchGame(game.numbers, draw));
  const ranks = matches.map((m) => m.rank).filter((r) => r > 0);
  const bestRank = (ranks.length ? Math.min(...ranks) : 0) as Rank;
  return {
    state: bestRank ? 'won' : 'lost',
    matches,
    prize: matches.reduce((sum, m) => sum + (m.prize ?? 0), 0),
    prizeUnknown: matches.some((m) => m.prize === null),
    bestRank,
  };
}

/** 게임 1건의 예상 세금. 200만원 이하 비과세, 3억원까지 22%, 초과분 33% */
export function estimateTax(prize: number): number {
  if (prize <= 2_000_000) return 0;
  const low = Math.min(prize, 300_000_000) * 0.22;
  const high = Math.max(0, prize - 300_000_000) * 0.33;
  return Math.floor(low + high);
}

export function ballColor(n: number): 'y' | 'b' | 'r' | 'k' | 'g' {
  if (n <= 10) return 'y';
  if (n <= 20) return 'b';
  if (n <= 30) return 'r';
  if (n <= 40) return 'k';
  return 'g';
}

/** 회차와 번호가 모두 같은 복권을 찾기 위한 키 (게임 순서 무관) */
export function contentKey(round: number, games: { numbers: number[] }[]): string {
  const rows = games.map((g) => [...g.numbers].sort((a, b) => a - b).join('-')).sort();
  return `${round}:${rows.join('|')}`;
}
