import { describe, expect, it } from 'vitest';
import { findPaper, normalizeLight, rotate, skewAngle, warp } from '../../src/scan/imaging';
import type { Gray } from '../../src/scan/types';

function canvas(width: number, height: number, paint: (x: number, y: number) => number): Gray {
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = paint(x, y);
  return { data, width, height };
}

describe('사진 보정', () => {
  it('어두운 배경에서 용지 모서리를 찾아 편다', () => {
    const img = canvas(400, 500, (x, y) => (x >= 80 && x < 300 && y >= 60 && y < 400 ? 240 : 40));
    const quad = findPaper(img)!;
    expect(quad[0].x).toBeCloseTo(80, -1);
    expect(quad[2].y).toBeCloseTo(400, -1);
    const flat = warp(img, quad, 680);
    expect(flat.height).toBe(680);
    expect(flat.data[flat.width * 340 + Math.floor(flat.width / 2)]).toBe(240);
  });
  it('용지가 화면을 채우면 자르지 않는다', () => {
    expect(findPaper(canvas(300, 300, () => 230))).toBeNull();
  });
  it.each([-12, -4, 7, 15])('%i도 기울어진 글줄을 바로 세운다', (angle) => {
    const lines = canvas(600, 600, (x, y) => (x > 100 && x < 500 && y > 100 && y < 500 && y % 40 < 12 ? 0 : 255));
    expect(skewAngle(rotate(lines, angle))).toBeCloseTo(-angle, 0);
  });
  it('그림자가 있어도 배경을 희게 만든다', () => {
    const img = canvas(400, 400, (x, y) => (y % 50 < 8 && x % 20 < 12 ? 30 : x < 200 ? 90 : 220));
    const out = normalizeLight(img);
    expect(out.data[400 * 30 + 60]).toBeGreaterThan(230);
    expect(out.data[400 * 30 + 350]).toBeGreaterThan(230);
    expect(out.data[400 * 3 + 345]).toBeLessThan(80);
  });
});
