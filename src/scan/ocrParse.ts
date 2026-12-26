/** OCR 글자 결과에서 회차, 게임 번호, 구매금액을 찾는다. */
import { isPlausibleRound, isValidNumber, type GameMode } from '../core/lotto';
import type { DraftGame, ScanDraft } from './types';

export interface OcrWord {
  text: string;
  confidence: number;
  box?: Box;
}
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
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
  // 용지의 번호는 작은 수부터 인쇄된다. 순서가 어긋나면 양쪽을 의심한다
  for (let i = 1; i < 6; i++) {
    const a = numbers[i - 1];
    const b = numbers[i];
    if (a !== null && b !== null && b <= a) uncertain[i - 1] = uncertain[i] = true;
  }
  return { mode: modeOf(label), numbers, uncertain };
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



/** 번호가 인쇄된 표의 위치. columns는 여섯 열의 가운데 x좌표 */
export interface NumberGrid {
  columns: number[];
  cellWidth: number;
  top: number;
  bottom: number;
  digitHeight: number;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** 두 자리 숫자 6개가 깔끔하게 읽힌 줄들로 번호 표의 위치를 추정한다 */
export function findGrid(lines: OcrLine[]): NumberGrid | null {
  const rows = lines
    .filter((line) => parseGameLine(line))
    .map((line) => line.filter((w) => w.box && /^\d{2}$/.test(w.text)).slice(-6))
    .filter((words) => words.length === 6)
    .map((words) => words.map((w) => w.box!));
  if (!rows.length) return null;
  const columns = Array.from({ length: 6 }, (_, i) => median(rows.map((r) => (r[i].x0 + r[i].x1) / 2)));
  const boxes = rows.flat();
  return {
    columns,
    cellWidth: median(boxes.map((b) => b.x1 - b.x0)),
    top: Math.min(...boxes.map((b) => b.y0)),
    bottom: Math.max(...boxes.map((b) => b.y1)),
    digitHeight: median(boxes.map((b) => b.y1 - b.y0)),
  };
}

export interface CellReading {
  text: string;
  confidence: number;
}

/** 전체 읽기(first)와 칸별 읽기(cells)를 합친다. 둘이 같으면 확정, 다르면 불확실로 표시한다 */
export function mergeReadings(first: DraftGame | null, cells: CellReading[], mode: GameMode): DraftGame {
  const numbers: (number | null)[] = [];
  const uncertain: boolean[] = [];
  cells.forEach((cell, i) => {
    const digits = cell.text.replace(/\D/g, '');
    const second = digits.length === 2 && isValidNumber(Number(digits)) ? Number(digits) : null;
    const before = first?.numbers[i] ?? null;
    numbers.push(second ?? before);
    uncertain.push(second === null || (before !== second && !(before === null && cell.confidence >= 90)));
  });
  for (let i = 1; i < numbers.length; i++) {
    const a = numbers[i - 1];
    const b = numbers[i];
    if (a !== null && b !== null && b <= a) uncertain[i - 1] = uncertain[i] = true;
  }
  return { mode: mode === 'unknown' ? (first?.mode ?? 'unknown') : mode, numbers, uncertain };
}
