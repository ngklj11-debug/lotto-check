/** 로또 6/45 용지 QR 문자열 해석. 주소는 열지 않고 번호만 꺼낸다. */
import { isPlausibleRound, isValidGame, type Game, type GameMode } from './lotto';

const HOSTS = new Set(['qr.dhlottery.co.kr', 'm.dhlottery.co.kr', 'www.dhlottery.co.kr', 'dhlottery.co.kr', 'qr.645lotto.net', 'm.645lotto.net']);
const MODES: Record<string, GameMode> = { q: 'auto', m: 'manual', s: 'semi' };
const MAX_LENGTH = 300;

export interface QrTicket {
  round: number;
  games: Game[];
  /** 게임 칸 뒤에 붙는 용지 고유 숫자. 중복 등록 판별에만 쓴다 */
  serial: string | null;
}

export type QrFailure = 'not-lotto' | 'broken';
export type QrResult = { ok: true; ticket: QrTicket } | { ok: false; reason: QrFailure };

/** 형식: 회차 4자리 + (구분 1자 + 번호 12자리) x 1~5 + 고유 숫자 */
export function parseQr(text: string, now = Date.now()): QrResult {
  const raw = text.trim();
  if (!raw || raw.length > MAX_LENGTH) return { ok: false, reason: 'not-lotto' };

  let value = raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.includes('/')) {
    let url: URL;
    try {
      url = new URL(/^https?:/i.test(raw) ? raw : `http://${raw}`);
    } catch {
      return { ok: false, reason: 'not-lotto' };
    }
    if (!/^https?:$/.test(url.protocol) || !HOSTS.has(url.hostname) || url.username || url.password || url.port) {
      return { ok: false, reason: 'not-lotto' };
    }
    value = url.searchParams.get('v') ?? '';
  }

  const match = /^(\d{4})((?:[qmsn]\d{12}){1,5})(\d{0,24})$/.exec(value);
  if (!match) return { ok: false, reason: /^\d{4}[qmsn]\d/.test(value) ? 'broken' : 'not-lotto' };

  const round = Number(match[1]);
  if (!isPlausibleRound(round, now)) return { ok: false, reason: 'broken' };

  const games: Game[] = [];
  for (const slot of match[2].match(/[qmsn]\d{12}/g)!) {
    if (slot[0] === 'n') continue;
    const numbers = slot.slice(1).match(/\d{2}/g)!.map(Number);
    if (!isValidGame(numbers)) return { ok: false, reason: 'broken' };
    games.push({ mode: MODES[slot[0]], numbers });
  }
  if (!games.length) return { ok: false, reason: 'broken' };
  return { ok: true, ticket: { round, games, serial: match[3] || null } };
}
