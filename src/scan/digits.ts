/** 숫자 한 글자를 판별하는 작은 신경망. 글자 인식(Tesseract)이 1처럼 좁은 숫자를 자주 놓쳐 따로 확인한다. */
import { isValidNumber } from '../core/lotto';
import { LAYERS, SCALES, WEIGHTS } from './digitModel';
import { splitCell, type Box } from './table';
import type { Gray } from './types';

interface Layer {
  weights: Float32Array;
  bias: Float32Array;
}

let layers: Layer[] | null = null;

function load(): Layer[] {
  const bytes = Int8Array.from(atob(WEIGHTS), (c) => c.charCodeAt(0));
  let offset = 0;
  const take = (count: number, scale: number) => Float32Array.from(bytes.subarray(offset, (offset += count)), (v) => v * scale);
  return LAYERS.slice(1).map((size, i) => ({ weights: take(LAYERS[i] * size, SCALES[i * 2]), bias: take(size, SCALES[i * 2 + 1]) }));
}

export function readDigit(glyph: Uint8Array): { digit: number; confidence: number } {
  layers ??= load();
  let values = Float32Array.from(glyph, (v) => v / 255);
  layers.forEach(({ weights, bias }, depth) => {
    const next = Float32Array.from(bias);
    for (let i = 0; i < values.length; i++) if (values[i]) for (let j = 0; j < next.length; j++) next[j] += values[i] * weights[i * next.length + j];
    if (depth < 2) for (let j = 0; j < next.length; j++) next[j] = Math.max(0, next[j]);
    values = next;
  });
  const digit = values.indexOf(Math.max(...values));
  return { digit, confidence: 1 / values.reduce((sum, v) => sum + Math.exp(v - values[digit]), 0) };
}

/** 한 칸의 두 자리 번호. 1~45가 아니면 null */
export function readCell(src: Gray, box: Box): { value: number; confidence: number } | null {
  const glyphs = splitCell(src, box);
  if (!glyphs) return null;
  const [tens, ones] = glyphs.map(readDigit);
  const value = tens.digit * 10 + ones.digit;
  return isValidNumber(value) ? { value, confidence: Math.min(tens.confidence, ones.confidence) } : null;
}
