import { parseQr, type QrTicket } from '../core/qr';
import { defaultAmount } from '../core/ticket';
import { recognizeText } from './ocr';
import type { ScanDraft } from './types';
import { decodeQr, prepareImage } from './workerClient';

const MAX_SIDE = 2200;
const PHOTO_SIDE = 1400;

export type ScanFailure = 'unreadable-file' | 'not-lotto' | 'nothing-found' | 'ocr-unavailable';
export type ScanResult = { ok: true; draft: ScanDraft } | { ok: false; reason: ScanFailure };

export function draftFromQr(ticket: QrTicket): ScanDraft {
  return {
    source: 'qr',
    round: ticket.round,
    roundUncertain: false,
    games: ticket.games.map((g) => ({ ...g, uncertain: Array(6).fill(false) })),
    amount: defaultAmount(ticket.round, ticket.games.length),
    serial: ticket.serial,
  };
}

function drawScaled(bitmap: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 보관용 사진. 위치정보(EXIF)는 다시 그리면서 사라진다 */
export async function compressPhoto(file: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = drawScaled(bitmap, PHOTO_SIDE);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  } catch {
    return null;
  }
}

/** 사진 1장 인식. QR을 먼저 읽고, 실패하면 글자를 읽는다 */
export async function recognizeFile(file: Blob, onStage?: (stage: 'qr' | 'ocr') => void): Promise<ScanResult> {
  let image: ImageData;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = drawScaled(bitmap, MAX_SIDE);
    bitmap.close();
    image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return { ok: false, reason: 'unreadable-file' };
  }

  onStage?.('qr');
  const texts = await decodeQr(image).catch(() => [] as string[]);
  for (const text of texts) {
    const parsed = parseQr(text);
    if (parsed.ok) return { ok: true, draft: draftFromQr(parsed.ticket) };
  }

  onStage?.('ocr');
  try {
    const draft = await recognizeText(await prepareImage(image));
    if (draft) return { ok: true, draft };
  } catch {
    return { ok: false, reason: 'ocr-unavailable' };
  }
  return { ok: false, reason: texts.length ? 'not-lotto' : 'nothing-found' };
}
