/** OCR 글자 결과에서 회차, 게임 번호, 구매금액을 찾는다. */
import { isPlausibleRound, isValidNumber, type GameMode } from '../core/lotto';
import type { Box } from './table';
import type { DraftGame, ScanDraft } from './types';

export interface OcrWord {
  text: string;
  confidence: number;
  box?: Box;
}
export type OcrLine = OcrWord[];

const LOW_CONFIDENCE = 80;
/** 숫자와 자주 혼동되는 글자 */
const LOOKALIKE: Record<string, string> = { O: '0', o: '0', Q: '0', D: '0', l: '1', I: '1', '|': '1', i: '1', Z: '2', z: '2', S: '5', s: '5', B: '8' };

interface Digit {
  char: string;
  confidence: number;
  guessed: boolean;
}

/** 단어에서 숫자만 꺼낸다. 숫자가 절반 미만이면 숫자 단어로 보지 않는다 */
function digitsOf(word: OcrWord): Digit[] {
  const chars = [...word.text].filter((c) => !/[.,:;'"`\-_~*]/.test(c));
  const real = chars.filter((c) => /\d/.test(c)).length;
  if (!chars.length || real * 2 < chars.length || real === 0) return [];
  return chars.flatMap((c): Digit[] => {
    if (/\d/.test(c)) return [{ char: c, confidence: word.confidence, guessed: false }];
    return LOOKALIKE[c] ? [{ char: LOOKALIKE[c], confidence: word.confidence, guessed: true }] : [];
  });
}

export function modeOf(text: string): GameMode {
  const t = text.replace(/\s/g, '');
  if (/반/.test(t)) return 'semi';
  if (/수/.test(t)) return 'manual';
  if (/자/.test(t)) return 'auto';
  return 'unknown';
}

const OTHER_LINE = /[/:₩\\]|회|일|원|금액|발행|추첨|지급|TR|\d{4}[-.]\d{2}/;

/** 번호 줄이면 게임으로 바꾼다. 줄 끝의 두 자리 숫자 6개가 번호다 */
export function parseGameLine(line: OcrLine): DraftGame | null {
  const text = line.map((w) => w.text).join(' ');
  if (OTHER_LINE.test(text)) return null;

  const firstNumeric = line.findIndex((w) => digitsOf(w).length > 0 && digitsOf(w).length === [...w.text].filter((c) => !/[.,:;'"`\-_~*]/.test(c)).length);
  if (firstNumeric < 0) return null;
  const label = line.slice(0, firstNumeric).map((w) => w.text).join(' ');
  const words = line.slice(firstNumeric).map(digitsOf).filter((d) => d.length > 0);

  // 정상적으로 두 자리씩 나뉘지 않았으면 이어 붙여 다시 자른다
  let pairs = words;
  if (words.some((w) => w.length !== 2)) {
    const all = words.flat();
    if (all.length === 12) pairs = Array.from({ length: 6 }, (_, i) => all.slice(i * 2, i * 2 + 2));
    else if (all.length > 12 && words.slice(-6).every((w) => w.length === 2)) pairs = words.slice(-6);
    else pairs = words.flatMap((w) => (w.length % 2 === 0 ? Array.from({ length: w.length / 2 }, (_, i) => w.slice(i * 2, i * 2 + 2)) : [w]));
  }
  if (pairs.length > 6) pairs = pairs.slice(-6);
  // 용지 고유번호처럼 다섯 자리씩 묶인 숫자 줄은 게임이 아니다
  if (pairs.length < 4 || words.filter((w) => w.length === 5).length >= 2) return null;

  const numbers: (number | null)[] = [];
  const uncertain: boolean[] = [];
  for (const pair of pairs) {
    const value = Number(pair.map((d) => d.char).join(''));
    const valid = pair.length === 2 && isValidNumber(value);
    numbers.push(valid ? value : null);
    uncertain.push(!valid || pair.some((d) => d.guessed || d.confidence < LOW_CONFIDENCE));
  }
  if (numbers.filter((n) => n !== null).length < 3) return null;
  while (numbers.length < 6) {
    numbers.push(null);
    uncertain.push(true);
  }
  return flagDisorder({ mode: modeOf(label), numbers, uncertain });
}

function roundFromDate(y: number, m: number, d: number): number | null {
  const time = Date.UTC(y, m - 1, d);
  const weeks = (time - Date.UTC(2002, 11, 7)) / 604_800_000;
  return Number.isInteger(weeks) && weeks >= 0 ? weeks + 1 : null;
}

/** 인쇄된 회차와 추첨일(토요일)을 서로 대조한다 */
export function findRound(lines: string[], now = Date.now()): { round: number | null; uncertain: boolean } {
  let printed: number | null = null;
  const byDate: number[] = [];
  for (const line of lines) {
    const compact = line.replace(/\s/g, '');
    const m = /(?:제|^\D{0,3})(\d{3,4})[회외희최]/.exec(compact);
    if (m && printed === null && isPlausibleRound(Number(m[1]), now)) printed = Number(m[1]);
    for (const d of compact.matchAll(/(20\d{2})[/.\-7l|](\d{2})[/.\-7l|](\d{2})/g)) {
      const round = roundFromDate(Number(d[1]), Number(d[2]), Number(d[3]));
      if (isPlausibleRound(round, now)) byDate.push(round);
    }
  }
  if (printed !== null) return { round: printed, uncertain: !byDate.includes(printed) };
  if (byDate.length) return { round: byDate[0], uncertain: byDate.some((r) => r !== byDate[0]) };
  return { round: null, uncertain: true };
}

export function findAmount(lines: string[]): number | null {
  for (const line of lines) {
    const compact = line.replace(/\s/g, '');
    const m = /(?:금액|₩|\\|W|￦)\D{0,3}(\d{1,2})[,.]?000/.exec(compact) ?? /(?:^|\D)(\d{1,2})[,.]000(?:원|$|\D)/.exec(compact);
    if (m) {
      const amount = Number(m[1]) * 1000;
      if (amount >= 1000 && amount <= 10_000) return amount;
    }
  }
  return null;
}

export function parseOcr(lines: OcrLine[], now = Date.now()): ScanDraft {
  const texts = lines.map((line) => line.map((w) => w.text).join(' '));
  const { round, uncertain } = findRound(texts, now);
  const games = lines.map(parseGameLine).filter((g): g is DraftGame => g !== null).slice(0, 5);
  return { source: 'ocr', round, roundUncertain: uncertain, games, amount: findAmount(texts), serial: null };
}

/** 인식이 얼마나 완전한지. 방향별 결과를 비교하는 데 쓴다 */
export function draftScore(draft: ScanDraft): number {
  let score = draft.round !== null ? (draft.roundUncertain ? 2 : 6) : 0;
  for (const game of draft.games) game.numbers.forEach((n, i) => (score += n === null ? -1 : game.uncertain[i] ? 1 : 3));
  return score;
}


/** 칸 안에 놓인 두 자리 숫자. 순서가 아니라 위치로 찾으므로 앞 칸을 놓쳐도 뒤 번호가 밀리지 않는다 */
export function wordInCell(lines: OcrLine[], cell: Box): number | null {
  for (const word of lines.flat()) {
    if (!word.box || !/^\d{2}$/.test(word.text)) continue;
    const x = (word.box.x0 + word.box.x1) / 2;
    const y = (word.box.y0 + word.box.y1) / 2;
    if (x > cell.x0 && x < cell.x1 && y > cell.y0 && y < cell.y1 && isValidNumber(Number(word.text))) return Number(word.text);
  }
  return null;
}

/** 이 값 이상이면 판별기 결과만으로도 확정한다 */
const SURE = 0.99;

/** 글자 인식(word), 숫자 판별기(seen), 확대해 다시 읽은 글자(again)를 맞춰 본다. 둘 이상 같아야 확정한다 */
export function decideCell(word: number | null, seen: { value: number; confidence: number } | null, again?: string): { value: number | null; uncertain: boolean } {
  const digits = again?.replace(/\D/g, '') ?? '';
  const third = digits.length === 2 && isValidNumber(Number(digits)) ? Number(digits) : null;
  if (seen) {
    const others = [word, third].filter((n) => n !== null);
    if (others.includes(seen.value)) return { value: seen.value, uncertain: false };
    if (!others.length) return { value: seen.value, uncertain: seen.confidence < SURE };
    if (seen.confidence >= SURE) return { value: seen.value, uncertain: true };
  }
  return { value: word ?? third ?? seen?.value ?? null, uncertain: word === null || word !== third };
}

/** 용지의 번호는 작은 수부터 인쇄된다. 순서가 어긋나면 양쪽을 의심한다 */
export function flagDisorder(game: DraftGame): DraftGame {
  const uncertain = [...game.uncertain];
  for (let i = 1; i < game.numbers.length; i++) {
    const a = game.numbers[i - 1];
    const b = game.numbers[i];
    if (a !== null && b !== null && b <= a) uncertain[i - 1] = uncertain[i] = true;
  }
  return { ...game, uncertain };
}
