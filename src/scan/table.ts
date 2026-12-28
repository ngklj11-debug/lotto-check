/** 번호 표를 글자 해석과 무관하게 픽셀로 찾는다. 여섯 칸이 같은 간격으로 놓인 줄이 번호 줄이다. */
import type { Gray } from './types';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 번호 표. 칸은 left + gap * 순서에서 시작하고 width 안에 두 자리 숫자가 있다 */
export interface NumberTable {
  left: number;
  gap: number;
  width: number;
  digitHeight: number;
  rows: { top: number; bottom: number }[];
}

export const GLYPH_WIDTH = 16;
export const GLYPH_HEIGHT = 20;
const INK = 128;
const COLUMNS = 6;
const MAX_ROWS = 5;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** 줄 안에서 잉크가 이어진 덩어리. maxGap 이하의 틈은 한 덩어리로 본다 */
function inkRuns(src: Gray, top: number, bottom: number, maxGap: number): { x0: number; x1: number }[] {
  const runs: { x0: number; x1: number }[] = [];
  for (let x = 0; x < src.width; x++) {
    let ink = false;
    for (let y = top; y < bottom && !ink; y++) ink = src.data[y * src.width + x] < INK;
    if (!ink) continue;
    const last = runs[runs.length - 1];
    if (last && x - last.x1 <= maxGap) last.x1 = x + 1;
    else runs.push({ x0: x, x1: x + 1 });
  }
  return runs;
}

/** 글자 인식이 알려 준 줄의 범위를 실제 잉크에 맞춘다. 위아래 여백이나 구분선이 섞여 있으면 나눈다 */
function inkBands(src: Gray, x0: number, x1: number, y0: number, y1: number): { top: number; bottom: number }[] {
  const bands: { top: number; bottom: number }[] = [];
  let top = -1;
  for (let y = y0; y <= y1; y++) {
    let ink = false;
    if (y < y1) for (let x = Math.max(0, x0); x < Math.min(src.width, x1) && !ink; x++) ink = src.data[y * src.width + x] < INK;
    if (ink && top < 0) top = y;
    if (!ink && top >= 0) {
      bands.push({ top, bottom: y });
      top = -1;
    }
  }
  return bands;
}

/** 두 자리 숫자만 한 덩어리 6개가 같은 간격으로 놓인 곳을 모두 찾는다 */
function evenSixes(runs: { x0: number; x1: number }[], height: number): { left: number; gap: number; width: number }[] {
  const cells = runs.filter((r) => r.x1 - r.x0 >= height * 0.4 && r.x1 - r.x0 <= height * 2.4);
  const found: { left: number; gap: number; width: number }[] = [];
  const slack = height * 0.4;
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const gap = cells[j].x0 - cells[i].x0;
      if (gap < height * 1.2) continue;
      if (gap > height * 8) break;
      const six = [cells[i], cells[j]];
      while (six.length < COLUMNS) {
        const want = six[0].x0 + ((six[six.length - 1].x0 - six[0].x0) / (six.length - 1)) * six.length;
        const next = cells.find((c) => Math.abs(c.x0 - want) <= slack);
        if (!next) break;
        six.push(next);
      }
      if (six.length < COLUMNS) continue;
      found.push({ left: six[0].x0, gap: (six[5].x0 - six[0].x0) / 5, width: Math.max(...six.map((c) => c.x1 - c.x0)) });
    }
  }
  return found;
}

/** 글자 줄의 위치(lines)를 실마리로 번호 표를 찾는다. 같은 위치의 여섯 칸이 가장 많이 나온 배치를 고른다 */
export function findTable(src: Gray, lines: Box[][]): NumberTable | null {
  type Six = { left: number; gap: number; width: number; height: number; y: number };
  const sixes: Six[] = [];
  for (const words of lines) {
    if (words.length < 3) continue;
    const y0 = Math.max(0, median(words.map((w) => w.y0)));
    const y1 = Math.min(src.height, median(words.map((w) => w.y1)));
    for (const { top, bottom } of inkBands(src, Math.min(...words.map((w) => w.x0)), Math.max(...words.map((w) => w.x1)), y0, y1)) {
      const height = bottom - top;
      if (height < 6) continue;
      // 두 자리 사이의 틈은 글꼴마다 달라 두 가지 기준으로 묶어 본다. 11은 특히 넓게 벌어진다
      for (const join of [0.45, 0.8]) for (const six of evenSixes(inkRuns(src, top, bottom, height * join), height)) sixes.push({ ...six, height, y: (top + bottom) / 2 });
    }
  }
  let best: Six[] = [];
  for (const a of sixes) {
    const same = sixes.filter((b) => Math.abs(a.left - b.left) < a.height * 0.5 && Math.abs(a.gap - b.gap) < a.height * 0.15 && Math.abs(a.height - b.height) < a.height * 0.35);
    // 표가 하나뿐인 줄이면 간격이 넓은 쪽이 번호 줄이다. 고유번호 같은 줄은 촘촘하다
    if (same.length > best.length || (same.length === best.length && a.gap > best[0].gap)) best = same;
  }
  if (!best.length) return null;
  const table = { left: median(best.map((s) => s.left)), gap: median(best.map((s) => s.gap)), width: Math.max(...best.map((s) => s.width)), digitHeight: median(best.map((s) => s.height)) };
  const rows = findRows(src, table);
  const anchor = median(best.map((s) => s.y));
  const start = rows.findIndex((r) => anchor > r.top - table.digitHeight && anchor < r.bottom + table.digitHeight);
  if (start < 0) return null;
  // 기준 줄에서 위아래로 간격이 이어지는 줄만 같은 표로 본다
  const middle = (r: { top: number; bottom: number }) => (r.top + r.bottom) / 2;
  const pitches = rows.slice(1).map((r, i) => middle(r) - middle(rows[i])).filter((p) => p < table.digitHeight * 6);
  const limit = pitches.length ? Math.min(...pitches) * 1.35 : 0;
  let from = start;
  let to = start;
  while (from > 0 && middle(rows[from]) - middle(rows[from - 1]) <= limit) from--;
  while (to < rows.length - 1 && middle(rows[to + 1]) - middle(rows[to]) <= limit) to++;
  if (to - from + 1 > MAX_ROWS) return null;
  return { ...table, rows: rows.slice(from, to + 1) };
}

/** 여섯 칸에는 모두 잉크가 있고 칸 사이는 비어 있는 줄을 찾는다 */
function findRows(src: Gray, { left, gap, width, digitHeight }: Omit<NumberTable, 'rows'>): { top: number; bottom: number }[] {
  const pad = Math.min((gap - width) / 2, digitHeight * 0.3);
  const inkBetween = (y: number, x0: number, x1: number) => {
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(src.width, x1); x++) if (src.data[y * src.width + x] < INK) return true;
    return false;
  };
  const rows: { top: number; bottom: number }[] = [];
  let top = -1;
  let cells = new Set<number>();
  let between = 0;
  for (let y = 0; y <= src.height; y++) {
    let inked = false;
    if (y < src.height) {
      for (let i = 0; i < COLUMNS; i++) {
        const x = left + gap * i;
        if (inkBetween(y, x - pad, x + width + pad)) {
          cells.add(i);
          inked = true;
        }
      }
    }
    if (inked) {
      if (top < 0) top = y;
      for (let i = 0; i < COLUMNS - 1; i++) {
        const x = left + gap * i + width;
        const space = gap - width;
        if (inkBetween(y, x + space * 0.35, x + space * 0.65)) {
          between++;
          break;
        }
      }
    } else if (top >= 0) {
      const height = y - top;
      if (cells.size === COLUMNS && height > digitHeight * 0.6 && height < digitHeight * 1.6 && between < height * 0.4) rows.push({ top, bottom: y });
      top = -1;
      cells = new Set();
      between = 0;
    }
  }
  return rows;
}

/** 번호 한 칸의 범위 */
export function cellBox({ left, gap, width, digitHeight, rows }: NumberTable, row: number, column: number): Box {
  const pad = Math.min((gap - width) / 2, digitHeight * 0.3);
  const x = left + gap * column;
  return { x0: Math.max(0, x - pad), x1: x + width + pad, y0: Math.max(0, rows[row].top - 2), y1: rows[row].bottom + 2 };
}

/** 한 칸을 십의 자리와 일의 자리 그림으로 나눈다. 두 글자로 볼 수 없으면 null */
export function splitCell(src: Gray, box: Box): [Uint8Array, Uint8Array] | null {
  const x0 = Math.max(0, Math.round(box.x0));
  const y0 = Math.max(0, Math.round(box.y0));
  const w = Math.min(src.width, Math.round(box.x1)) - x0;
  const h = Math.min(src.height, Math.round(box.y1)) - y0;
  if (w < 4 || h < 6) return null;
  const ink = (x: number, y: number) => 255 - src.data[(y0 + y) * src.width + x0 + x];
  let max = 0;
  const cols = new Float64Array(w);
  const peak = new Float64Array(w);
  const rowPeak = new Float64Array(h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = ink(x, y);
      cols[x] += v;
      peak[x] = Math.max(peak[x], v);
      rowPeak[y] = Math.max(rowPeak[y], v);
      max = Math.max(max, v);
    }
  }
  if (max < 90) return null;
  const limit = max * 0.35;
  const first = peak.findIndex((v) => v > limit);
  const last = peak.findLastIndex((v) => v > limit);
  const top = rowPeak.findIndex((v) => v > limit);
  const bottom = rowPeak.findLastIndex((v) => v > limit) + 1;
  const width = last - first + 1;
  if (width < (bottom - top) * 0.35) return null;
  // 가운데 부근에서 잉크가 가장 적은 세로줄을 경계로 삼는다
  const center = (first + last) / 2;
  let cut = -1;
  let least = Infinity;
  for (let x = Math.ceil(first + width * 0.2); x <= Math.floor(last - width * 0.2); x++) {
    const cost = cols[x] / (max * (bottom - top)) + (0.25 * Math.abs(x - center)) / width;
    if (cost < least) {
      least = cost;
      cut = x;
    }
  }
  if (cut < 0) return null;
  const glyph = (from: number, to: number): Uint8Array | null => {
    let a = from;
    let b = to;
    while (a <= b && peak[a] <= limit) a++;
    while (b >= a && peak[b] <= limit) b--;
    if (b < a) return null;
    // 세로를 맞추고 가로 비율은 유지한다. 1처럼 좁은 글자의 폭도 판단 근거가 된다
    const scaleY = (bottom - top) / GLYPH_HEIGHT;
    const scaleX = Math.max(scaleY, (b - a + 1) / GLYPH_WIDTH);
    const startX = (a + b + 1) / 2 - (GLYPH_WIDTH / 2) * scaleX;
    const out = new Uint8Array(GLYPH_WIDTH * GLYPH_HEIGHT);
    for (let gy = 0; gy < GLYPH_HEIGHT; gy++) {
      for (let gx = 0; gx < GLYPH_WIDTH; gx++) {
        let sum = 0;
        for (let k = 0; k < 9; k++) {
          const sx = startX + (gx + ((k % 3) + 0.5) / 3) * scaleX - 0.5;
          const sy = top + (gy + (Math.floor(k / 3) + 0.5) / 3) * scaleY - 0.5;
          const fx0 = Math.floor(sx);
          const fy0 = Math.floor(sy);
          for (const [px, py, weight] of [
            [fx0, fy0, (1 - sx + fx0) * (1 - sy + fy0)],
            [fx0 + 1, fy0, (sx - fx0) * (1 - sy + fy0)],
            [fx0, fy0 + 1, (1 - sx + fx0) * (sy - fy0)],
            [fx0 + 1, fy0 + 1, (sx - fx0) * (sy - fy0)],
          ]) {
            if (px >= from && px <= to && py >= 0 && py < h) sum += ink(px, py) * weight;
          }
        }
        out[gy * GLYPH_WIDTH + gx] = Math.min(255, (sum / 9 / max) * 255);
      }
    }
    return out;
  };
  const tens = glyph(first, cut);
  const ones = glyph(cut, last);
  return tens && ones ? [tens, ones] : null;
}
