import { contentKey, drawDate, gamePrice, isPlausibleRound, isValidGame, type Game } from './lotto';

export type TicketSource = 'qr' | 'ocr' | 'manual';

/** 보관함에 저장되는 복권 1장 */
export interface Ticket {
  id: string;
  round: number;
  games: Game[];
  /** 구매금액(원) */
  amount: number;
  source: TicketSource;
  /** QR에 담긴 용지 고유 숫자 */
  serial: string | null;
  /** 회차+번호 키. 중복 확인용 */
  key: string;
  createdAt: number;
  photoId: string | null;
  claimed: boolean;
}

export type TicketDraft = Pick<Ticket, 'round' | 'games' | 'amount' | 'source' | 'serial'>;

export function createTicket(draft: TicketDraft, photoId: string | null, now = Date.now()): Ticket {
  return { ...draft, id: crypto.randomUUID(), key: contentKey(draft.round, draft.games), createdAt: now, photoId, claimed: false };
}

export function defaultAmount(round: number, gameCount: number): number {
  return gamePrice(round) * gameCount;
}

/** same = 같은 용지, similar = 회차와 번호만 같음(같은 번호로 여러 장 샀을 수 있음) */
export type DuplicateKind = 'same' | 'similar' | null;

export function duplicateKind(draft: TicketDraft, others: Pick<Ticket, 'key' | 'serial'>[]): DuplicateKind {
  const key = contentKey(draft.round, draft.games);
  let similar = false;
  for (const other of others) {
    if (other.key !== key) continue;
    if (draft.serial && other.serial) {
      if (draft.serial === other.serial) return 'same';
    } else {
      similar = true;
    }
  }
  return similar ? 'similar' : null;
}

const MODES = ['auto', 'manual', 'semi', 'unknown'];
const SOURCES = ['qr', 'ocr', 'manual'];

/** 백업 파일처럼 믿을 수 없는 값에서 Ticket을 만든다. 하나라도 어긋나면 null */
export function sanitizeTicket(value: unknown): Ticket | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || !/^[\w-]{1,64}$/.test(v.id)) return null;
  if (typeof v.round !== 'number' || !isPlausibleRound(v.round)) return null;
  if (!Array.isArray(v.games) || v.games.length < 1 || v.games.length > 5) return null;
  const games: Game[] = [];
  for (const g of v.games as Record<string, unknown>[]) {
    if (!g || !Array.isArray(g.numbers) || !isValidGame(g.numbers as number[]) || !MODES.includes(g.mode as string)) return null;
    games.push({ numbers: [...(g.numbers as number[])], mode: g.mode as Game['mode'] });
  }
  if (!Number.isSafeInteger(v.amount) || (v.amount as number) < 0 || (v.amount as number) > 1_000_000) return null;
  if (!SOURCES.includes(v.source as string)) return null;
  const serial = typeof v.serial === 'string' && /^\d{1,24}$/.test(v.serial) ? v.serial : null;
  const createdAt = Number.isFinite(v.createdAt) ? (v.createdAt as number) : Date.parse(drawDate(v.round));
  const photoId = typeof v.photoId === 'string' && /^[\w-]{1,64}$/.test(v.photoId) ? v.photoId : null;
  return { id: v.id, round: v.round, games, amount: v.amount as number, source: v.source as TicketSource, serial, key: contentKey(v.round, games), createdAt, photoId, claimed: v.claimed === true };
}
