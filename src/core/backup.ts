import { isPlausibleRound, isValidGame, isValidNumber } from './lotto';
import { sanitizeTicket, type Ticket } from './ticket';

export interface ManualDraw {
  round: number;
  numbers: number[];
  bonus: number;
}

/** 번호 생성기로 만들어 저장한 번호 */
export interface Pick {
  id: string;
  createdAt: number;
  games: number[][];
}

export interface BackupPhoto {
  id: string;
  /** data:image/jpeg;base64,... */
  data: string;
}

export interface BackupFile {
  app: 'lotto-check';
  version: 1;
  exportedAt: string;
  tickets: Ticket[];
  manualDraws: ManualDraw[];
  photos: BackupPhoto[];
  /** 1.1.0부터 추가. 이전 백업에는 없다 */
  picks?: Pick[];
}

export interface ParsedBackup {
  tickets: Ticket[];
  manualDraws: ManualDraw[];
  photos: BackupPhoto[];
  picks: Pick[];
  /** 형식이 어긋나 건너뛴 항목 수 */
  skipped: number;
}

export function buildBackup(tickets: Ticket[], manualDraws: ManualDraw[], photos: BackupPhoto[], picks: Pick[], now = new Date()): BackupFile {
  return { app: 'lotto-check', version: 1, exportedAt: now.toISOString(), tickets, manualDraws, photos, picks };
}

function sanitizePick(value: unknown): Pick | null {
  const v = value as Partial<Pick> | null;
  if (!v || typeof v.id !== 'string' || !/^[\w-]{1,64}$/.test(v.id) || !Number.isFinite(v.createdAt)) return null;
  if (!Array.isArray(v.games) || !v.games.length || v.games.length > 5 || !v.games.every((g) => Array.isArray(g) && isValidGame(g))) return null;
  return { id: v.id, createdAt: v.createdAt!, games: v.games.map((g) => [...g]) };
}

export function sanitizeManualDraw(value: unknown): ManualDraw | null {
  const v = value as Partial<ManualDraw> | null;
  if (!v || typeof v.round !== 'number' || !isPlausibleRound(v.round) || !Array.isArray(v.numbers)) return null;
  if (!isValidGame(v.numbers) || !isValidNumber(v.bonus) || v.numbers.includes(v.bonus)) return null;
  return { round: v.round, numbers: [...v.numbers].sort((a, b) => a - b), bonus: v.bonus };
}

export function parseBackup(text: string): ParsedBackup {
  let json: Partial<BackupFile>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('백업 파일을 읽을 수 없습니다. JSON 파일인지 확인하세요');
  }
  if (json?.app !== 'lotto-check') throw new Error('이 앱에서 만든 백업 파일이 아닙니다');
  if (json.version !== 1) throw new Error('더 최신 버전에서 만든 백업입니다. 앱을 업데이트하세요');
  if (!Array.isArray(json.tickets)) throw new Error('백업 파일에 복권 목록이 없습니다');

  const tickets = json.tickets.map(sanitizeTicket);
  const manualDraws = (Array.isArray(json.manualDraws) ? json.manualDraws : []).map(sanitizeManualDraw);
  const photos = (Array.isArray(json.photos) ? json.photos : []).map((p) =>
    p && typeof p.id === 'string' && /^[\w-]{1,64}$/.test(p.id) && typeof p.data === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.data) ? { id: p.id, data: p.data } : null,
  );
  const picks = (Array.isArray(json.picks) ? json.picks : []).map(sanitizePick);
  const present = <T,>(list: (T | null)[]) => list.filter((x): x is T => x !== null);
  const result = { tickets: present(tickets), manualDraws: present(manualDraws), photos: present(photos), picks: present(picks) };
  return { ...result, skipped: tickets.length + manualDraws.length + photos.length + picks.length - result.tickets.length - result.manualDraws.length - result.photos.length - result.picks.length };
}
