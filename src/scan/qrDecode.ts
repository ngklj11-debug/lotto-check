/** 훼손되거나 흐린 QR까지 단계별로 시도하는 판독기 (ZXing C++ WASM) */
import { readBarcodes, type ReaderOptions, type ReadResult } from 'zxing-wasm/reader';
import { crop, enlarge, normalizeLight, sharpen, shrink, toGray, toRgba } from './imaging';
import type { Gray } from './types';

const BASE: ReaderOptions = { formats: ['QRCode'], tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 4 };

const textsOf = (results: ReadResult[]) => results.filter((r) => r.isValid && r.text).map((r) => r.text);

/** 카메라 미리보기용. 한 번만 빠르게 시도한다 */
export async function decodeFast(image: ImageData): Promise<string[]> {
  return textsOf(await readBarcodes(image, { ...BASE, tryDownscale: false }));
}

/** 사진용. 원본에서 실패하면 밝기 보정, 선명화, 확대 순서로 다시 시도한다 */
export async function decodeThorough(image: ImageData): Promise<string[]> {
  let found = textsOf(await readBarcodes(image, BASE));
  if (found.length) return found;

  const gray = toGray(image.data, image.width, image.height);
  const flat = normalizeLight(gray);
  const small = shrink(flat, 1000);
  const attempts: (() => [Gray, ReaderOptions['binarizer']])[] = [
    () => [flat, 'LocalAverage'],
    () => [flat, 'GlobalHistogram'],
    () => [sharpen(flat, 2.5), 'LocalAverage'],
    () => [small, 'GlobalHistogram'],
    () => [sharpen(small, 2.5), 'GlobalHistogram'],
  ];
  let area: { x: number; y: number; size: number } | null = null;
  for (const attempt of attempts) {
    const [img, binarizer] = attempt();
    const results = await readBarcodes(toRgba(img), { ...BASE, binarizer, returnErrors: true });
    found = textsOf(results);
    if (found.length) return found;
    const failed = results.find((r) => r.position);
    if (failed && !area) {
      const p = failed.position;
      const k = gray.width / img.width;
      const xs = [p.topLeft.x, p.topRight.x, p.bottomLeft.x, p.bottomRight.x].map((v) => v * k);
      const ys = [p.topLeft.y, p.topRight.y, p.bottomLeft.y, p.bottomRight.y].map((v) => v * k);
      area = { x: Math.min(...xs), y: Math.min(...ys), size: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
    }
  }

  // 위치는 찾았지만 읽지 못한 QR은 그 부분만 잘라 확대한다
  if (area && area.size > 40) {
    const pad = area.size * 0.2;
    const part = crop(gray, area.x - pad, area.y - pad, area.size + pad * 2, area.size + pad * 2);
    const big = enlarge(part, Math.min(4, Math.max(1, 900 / part.width)));
    for (const amount of [0, 2, 4]) {
      const img = toRgba(amount ? sharpen(normalizeLight(big), amount) : normalizeLight(big));
      for (const binarizer of ['GlobalHistogram', 'LocalAverage'] as const) {
        found = textsOf(await readBarcodes(img, { ...BASE, binarizer }));
        if (found.length) return found;
      }
    }
  }
  return [];
}
