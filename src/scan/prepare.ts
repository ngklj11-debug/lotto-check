import { findPaper, normalizeLight, rotate, shrink, skewAngle, toGray, warp } from './imaging';
import type { Gray } from './types';

const OCR_LONG_SIDE = 1500;

/** 사진을 OCR에 맞는 바른 흑백 이미지로 만든다. 상하좌우 방향은 아직 정해지지 않은 상태다 */
export function prepareForOcr(image: ImageData): Gray {
  const gray = toGray(image.data, image.width, image.height);
  const paper = findPaper(gray);
  const flat = normalizeLight(paper ? warp(gray, paper, OCR_LONG_SIDE) : shrink(gray, OCR_LONG_SIDE));
  // 옆으로 누운 글줄에서도 각도를 찾도록 두 방향을 모두 본다
  const angle = skewAngle(flat, paper ? 8 : 20);
  return rotate(flat, angle);
}
