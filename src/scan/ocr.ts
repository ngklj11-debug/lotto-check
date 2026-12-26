/** Tesseract.js OCR. 처음 필요할 때만 불러오며, 파일은 모두 이 사이트에서 받는다. */
import type { PSM, Worker as OcrWorker } from 'tesseract.js';
import { findRows, looksSideways, toGray } from './imaging';
import { draftScore, findGrid, mergeReadings, modeOf, parseGameLine, parseOcr, type Box, type CellReading, type OcrLine } from './ocrParse';
import type { DraftGame, Gray, ScanDraft } from './types';
import { rotateImage } from './workerClient';

const OCR_BASE = new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href;
const OCR_LANGUAGE = 'kor';
/** 페이지 분할 방식 (Tesseract PSM 6·7·8) */
const PAGE = { BLOCK: '6' as PSM, LINE: '7' as PSM, WORD: '8' as PSM };

let ready: Promise<OcrWorker> | null = null;

function getOcr(): Promise<OcrWorker> {
  ready ??= (async () => {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker(OCR_LANGUAGE, 1, {
      workerPath: `${OCR_BASE}worker.min.js`,
      corePath: OCR_BASE.replace(/\/$/, ''),
      langPath: OCR_BASE.replace(/\/$/, ''),
      workerBlobURL: false,
      cacheMethod: 'none',
    });
    return worker;
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

/** 오프라인에서도 쓸 수 있도록 OCR 파일을 미리 받아둔다 */
export async function preloadOcr(): Promise<void> {
  await getOcr();
}

function toCanvas(image: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas;
}

async function readLines(canvas: HTMLCanvasElement): Promise<OcrLine[]> {
  const ocr = await getOcr();
  await ocr.setParameters({ tessedit_pageseg_mode: PAGE.BLOCK, tessedit_char_whitelist: '' });
  const { data } = await ocr.recognize(canvas, {}, { blocks: true });
  return (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).map((l) => l.words.map((w) => ({ text: w.text, confidence: w.confidence, box: w.bbox })));
}

/** 이미지 일부를 글자 높이 48px 정도로 확대하고 흰 여백을 둘러 한 덩어리로 읽는다 */
async function readPart(image: HTMLCanvasElement, box: Box, digitHeight: number): Promise<CellReading> {
  const scale = 48 / digitHeight;
  const margin = 24;
  const part = document.createElement('canvas');
  part.width = Math.round((box.x1 - box.x0) * scale) + margin * 2;
  part.height = Math.round((box.y1 - box.y0) * scale) + margin * 2;
  const ctx = part.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, part.width, part.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0, margin, margin, part.width - margin * 2, part.height - margin * 2);
  const { data } = await (await getOcr()).recognize(part);
  return { text: data.text.trim(), confidence: data.confidence };
}

/** 번호를 한 칸씩 다시 읽어 전체 읽기 결과와 대조한다 */
async function verifyCells(image: ImageData, canvas: HTMLCanvasElement, lines: OcrLine[], draft: ScanDraft): Promise<DraftGame[]> {
  const grid = findGrid(lines);
  if (!grid) return draft.games;
  const gray = toGray(image.data, image.width, image.height);
  const pitchLimit = grid.digitHeight * 12;
  const rows = findRows(gray, grid.columns, grid.cellWidth, grid.digitHeight).filter((r) => r.bottom > grid.top - pitchLimit && r.top < grid.bottom + pitchLimit).slice(0, 5);
  if (rows.length < draft.games.length) return draft.games;

  const ocr = await getOcr();
  const firstOf = (row: { top: number; bottom: number }) => {
    const line = lines.find((l) => {
      const box = l.find((w) => w.box && /\d/.test(w.text))?.box;
      const middle = box ? (box.y0 + box.y1) / 2 : -1;
      return middle > row.top && middle < row.bottom && parseGameLine(l);
    });
    return line ? parseGameLine(line) : null;
  };
  const gap = (grid.columns[5] - grid.columns[0]) / 5;
  const reach = Math.min(gap / 2, grid.cellWidth * 0.75);
  const games: DraftGame[] = [];
  for (const row of rows) {
    await ocr.setParameters({ tessedit_pageseg_mode: PAGE.WORD, tessedit_char_whitelist: '0123456789' });
    const cells: CellReading[] = [];
    for (const x of grid.columns) cells.push(await readPart(canvas, { x0: x - reach, x1: x + reach, y0: row.top - 2, y1: row.bottom + 2 }, grid.digitHeight));
    const first = firstOf(row);
    let mode = first?.mode ?? 'unknown';
    if (mode === 'unknown') {
      await ocr.setParameters({ tessedit_pageseg_mode: PAGE.LINE, tessedit_char_whitelist: '' });
      const pad = grid.digitHeight * 0.35;
      const label = await readPart(canvas, { x0: Math.max(0, grid.columns[0] - reach - gap * 3), x1: grid.columns[0] - reach, y0: Math.max(0, row.top - pad), y1: row.bottom + pad }, grid.digitHeight);
      mode = modeOf(label.text);
    }
    games.push(mergeReadings(first, cells, mode));
  }
  return games;
}

/** 바른 방향을 모르므로 회전해 가며 읽고 가장 잘 읽힌 방향의 번호를 칸별로 확인한다 */
export async function recognizeText(gray: Gray): Promise<ScanDraft | null> {
  let best: { image: ImageData; canvas: HTMLCanvasElement; lines: OcrLine[]; draft: ScanDraft } | null = null;
  for (const degrees of looksSideways(gray) ? [90, 270, 0, 180] : [0, 180, 90, 270]) {
    const image = await rotateImage(gray, degrees);
    const canvas = toCanvas(image);
    const lines = await readLines(canvas);
    const draft = parseOcr(lines);
    if (draft.games.length && (!best || draftScore(draft) > draftScore(best.draft))) best = { image, canvas, lines, draft };
    if (best && best.draft.round !== null && draftScore(best.draft) >= best.draft.games.length * 8) break;
  }
  if (!best) return null;
  return { ...best.draft, games: await verifyCells(best.image, best.canvas, best.lines, best.draft) };
}
