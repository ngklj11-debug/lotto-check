/** Tesseract.js OCR. 처음 필요할 때만 불러오며, 파일은 모두 이 사이트에서 받는다. */
import type { PSM, Worker as OcrWorker } from 'tesseract.js';
import { readCell } from './digits';
import { looksSideways, toGray } from './imaging';
import { decideCell, draftScore, flagDisorder, modeOf, parseOcr, wordInCell, type OcrLine } from './ocrParse';
import { cellBox, findTable, type Box, type NumberTable } from './table';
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
async function readPart(image: HTMLCanvasElement, box: Box, digitHeight: number): Promise<string> {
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
  return data.text.trim();
}

interface Page {
  gray: Gray;
  canvas: HTMLCanvasElement;
  lines: OcrLine[];
  table: NumberTable | null;
  draft: ScanDraft;
}

/** 번호 칸을 위치로 정하고, 칸마다 글자 인식과 숫자 판별기의 결과를 맞춰 본다 */
function readPage(image: ImageData, canvas: HTMLCanvasElement, lines: OcrLine[]): Page {
  const gray = toGray(image.data, image.width, image.height);
  const draft = parseOcr(lines);
  const table = findTable(gray, lines.map((line) => line.flatMap((w) => w.box ?? [])));
  // 칸의 위치를 확인하지 못하면 번호가 옆 칸으로 밀렸을 수 있다
  if (!table) return { gray, canvas, lines, table, draft: { ...draft, games: draft.games.map((g) => ({ ...g, uncertain: g.uncertain.map(() => true) })) } };
  const games = table.rows.map((row, r): DraftGame => {
    const cells = Array.from({ length: 6 }, (_, i) => decideCell(wordInCell(lines, cellBox(table, r, i)), readCell(gray, cellBox(table, r, i))));
    const label = lines.map((line) => line.filter((w) => w.box && w.box.x1 < table.left && w.box.y0 < row.bottom && w.box.y1 > row.top).map((w) => w.text).join('')).join('');
    return flagDisorder({ mode: modeOf(label), numbers: cells.map((c) => c.value), uncertain: cells.map((c) => c.uncertain) });
  });
  return { gray, canvas, lines, table, draft: { ...draft, games } };
}

/** 확정하지 못한 칸과 구분만 그 부분을 확대해 한 번 더 읽는다 */
async function readAgain({ gray, canvas, lines, table, draft }: Page): Promise<DraftGame[]> {
  if (!table) return draft.games;
  const ocr = await getOcr();
  const games: DraftGame[] = [];
  for (const [r, game] of draft.games.entries()) {
    const numbers = [...game.numbers];
    const uncertain = [...game.uncertain];
    await ocr.setParameters({ tessedit_pageseg_mode: PAGE.WORD, tessedit_char_whitelist: '0123456789' });
    for (let i = 0; i < 6; i++) {
      if (!uncertain[i]) continue;
      const box = cellBox(table, r, i);
      const cell = decideCell(wordInCell(lines, box), readCell(gray, box), await readPart(canvas, box, table.digitHeight));
      numbers[i] = cell.value;
      uncertain[i] = cell.uncertain;
    }
    let mode = game.mode;
    if (mode === 'unknown') {
      await ocr.setParameters({ tessedit_pageseg_mode: PAGE.LINE, tessedit_char_whitelist: '' });
      const pad = table.digitHeight * 0.35;
      const { top, bottom } = table.rows[r];
      mode = modeOf(await readPart(canvas, { x0: Math.max(0, table.left - table.gap * 3), x1: table.left - pad, y0: Math.max(0, top - pad), y1: bottom + pad }, table.digitHeight));
    }
    games.push(flagDisorder({ mode, numbers, uncertain }));
  }
  return games;
}

/** 바른 방향을 모르므로 회전해 가며 읽고 가장 잘 읽힌 방향의 결과를 쓴다 */
export async function recognizeText(gray: Gray): Promise<ScanDraft | null> {
  let best: Page | null = null;
  for (const degrees of looksSideways(gray) ? [90, 270, 0, 180] : [0, 180, 90, 270]) {
    const image = await rotateImage(gray, degrees);
    const canvas = toCanvas(image);
    const page = readPage(image, canvas, await readLines(canvas));
    if (page.draft.games.length && (!best || draftScore(page.draft) > draftScore(best.draft))) best = page;
    if (best && best.draft.round !== null && draftScore(best.draft) >= best.draft.games.length * 8) break;
  }
  return best && { ...best.draft, games: await readAgain(best) };
}
