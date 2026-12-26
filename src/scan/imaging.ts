/** OCR 전처리. 용지 찾기, 원근 보정, 기울기, 밝기 보정을 순수 함수로 구현한다. */
import type { Gray, Point, Quad } from './types';

export function toGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) data[i] = (rgba[j] * 77 + rgba[j + 1] * 151 + rgba[j + 2] * 28) >> 8;
  return { data, width, height };
}

export function toRgba({ data, width, height }: Gray): ImageData {
  const out = new ImageData(width, height);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) {
    out.data[j] = out.data[j + 1] = out.data[j + 2] = data[i];
    out.data[j + 3] = 255;
  }
  return out;
}

/** 면적 평균 축소. 원본이 더 작으면 그대로 돌려준다 */
export function shrink(src: Gray, maxSide: number): Gray {
  const scale = Math.max(src.width, src.height) / maxSide;
  if (scale <= 1) return src;
  const width = Math.max(1, Math.round(src.width / scale));
  const height = Math.max(1, Math.round(src.height / scale));
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * scale);
    const y1 = Math.max(y0 + 1, Math.min(src.height, Math.floor((y + 1) * scale)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * scale);
      const x1 = Math.max(x0 + 1, Math.min(src.width, Math.floor((x + 1) * scale)));
      let sum = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) sum += src.data[yy * src.width + xx];
      data[y * width + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return { data, width, height };
}

export function otsu(data: Uint8ClampedArray): number {
  const hist = new Float64Array(256);
  for (const v of data) hist[v]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];
  let weight = 0;
  let sum = 0;
  let best = -1;
  let threshold = 127;
  for (let i = 0; i < 256; i++) {
    weight += hist[i];
    if (!weight || weight === data.length) continue;
    sum += i * hist[i];
    const diff = sum / weight - (total - sum) / (data.length - weight);
    const score = weight * (data.length - weight) * diff * diff;
    if (score > best) {
      best = score;
      threshold = i;
    }
  }
  return threshold;
}

const quadArea = (q: Quad) => Math.abs(q.reduce((s, p, i) => s + p.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * p.y, 0)) / 2;

/** 밝기 threshold보다 밝은 가장 큰 덩어리의 네 모서리(좌상·우상·우하·좌하)와 채워진 비율 */
function brightQuad({ data, width: w, height: h }: Gray, threshold: number): { quad: Quad; area: number; fill: number } | null {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let bestSize = 0;
  let quad: Quad | null = null;
  const visit = (i: number) => {
    if (!seen[i] && data[i] > threshold) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let start = 0; start < data.length; start++) {
    let size = 0;
    const c: Quad = [
      { x: w, y: h },
      { x: 0, y: h },
      { x: 0, y: 0 },
      { x: w, y: 0 },
    ];
    visit(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      size++;
      if (x + y < c[0].x + c[0].y) c[0] = { x, y };
      if (x - y > c[1].x - c[1].y) c[1] = { x, y };
      if (x + y > c[2].x + c[2].y) c[2] = { x, y };
      if (x - y < c[3].x - c[3].y) c[3] = { x, y };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    if (size > bestSize) {
      bestSize = size;
      quad = c;
    }
  }
  if (!quad) return null;
  const area = quadArea(quad);
  return { quad, area, fill: bestSize / Math.max(1, area) };
}

/** 어두운 배경 위의 밝은 용지를 찾는다. 확실하지 않으면 null */
export function findPaper(src: Gray): Quad | null {
  const small = shrink(src, 360);
  const total = small.width * small.height;
  const base = otsu(small.data);
  let best: { quad: Quad; area: number } | null = null;
  // 그림자가 진 용지는 한 가지 기준으로는 반쪽만 잡히므로 기준을 낮춰 가며 가장 큰 사각형을 고른다
  for (const factor of [1, 0.8, 0.65, 0.5]) {
    const found = brightQuad(small, base * factor);
    if (!found || found.area < total * 0.08 || found.area > total * 0.95 || found.fill < 0.6 || found.fill > 1.12) continue;
    if (!best || found.area > best.area * 1.03) best = found;
  }
  if (!best) return null;
  const sx = src.width / small.width;
  const sy = src.height / small.height;
  return best.quad.map((p) => ({ x: (p.x + 0.5) * sx, y: (p.y + 0.5) * sy })) as Quad;
}

/** 출력 사각형 좌표를 원본 좌표로 옮기는 3x3 변환 */
function homography(width: number, height: number, q: Quad): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const dy3 = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return [(p1.x - p0.x + g * p1.x) / width, (p3.x - p0.x + h * p3.x) / height, p0.x, (p1.y - p0.y + g * p1.y) / width, (p3.y - p0.y + h * p3.y) / height, p0.y, g / width, h / height];
}

function sample(src: Gray, x: number, y: number, outside: number): number {
  if (x < 0 || y < 0 || x > src.width - 1 || y > src.height - 1) return outside;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, src.width - 1);
  const y1 = Math.min(y0 + 1, src.height - 1);
  const fx = x - x0;
  const fy = y - y0;
  const { data, width } = src;
  return (data[y0 * width + x0] * (1 - fx) + data[y0 * width + x1] * fx) * (1 - fy) + (data[y1 * width + x0] * (1 - fx) + data[y1 * width + x1] * fx) * fy;
}

/** 사각형 영역을 폭 width의 바른 직사각형으로 편다 */
export function warp(src: Gray, quad: Quad, longSide: number): Gray {
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const w0 = (dist(quad[0], quad[1]) + dist(quad[3], quad[2])) / 2;
  const h0 = (dist(quad[0], quad[3]) + dist(quad[1], quad[2])) / 2;
  const scale = longSide / Math.max(w0, h0);
  const width = Math.max(1, Math.round(w0 * scale));
  const height = Math.max(1, Math.round(h0 * scale));
  const m = homography(width, height, quad);
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const z = m[6] * x + m[7] * y + 1;
      data[y * width + x] = sample(src, (m[0] * x + m[1] * y + m[2]) / z, (m[3] * x + m[4] * y + m[5]) / z, 255);
    }
  }
  return { data, width, height };
}

/** 가운데를 중심으로 회전. 양수 = 시계 방향 */
export function rotate(src: Gray, degrees: number): Gray {
  if (!degrees) return src;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const width = Math.round(Math.abs(src.width * cos) + Math.abs(src.height * sin));
  const height = Math.round(Math.abs(src.width * sin) + Math.abs(src.height * cos));
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - (width - 1) / 2;
      const dy = y - (height - 1) / 2;
      data[y * width + x] = sample(src, dx * cos + dy * sin + (src.width - 1) / 2, -dx * sin + dy * cos + (src.height - 1) / 2, 255);
    }
  }
  return { data, width, height };
}

/** 그림자와 조명 차이를 없애고 글자 대비를 높인다 */
export function normalizeLight(src: Gray): Gray {
  const block = Math.max(8, Math.round(Math.max(src.width, src.height) / 48));
  const bw = Math.ceil(src.width / block);
  const bh = Math.ceil(src.height / block);
  let bg = new Float32Array(bw * bh);
  for (let y = 0; y < src.height; y++) {
    const row = Math.floor(y / block) * bw;
    for (let x = 0; x < src.width; x++) {
      const i = row + Math.floor(x / block);
      const v = src.data[y * src.width + x];
      if (v > bg[i]) bg[i] = v;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(bg.length);
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let sum = 0;
        let count = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(bh - 1, y + 1); yy++) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(bw - 1, x + 1); xx++) {
            sum += bg[yy * bw + xx];
            count++;
          }
        }
        next[y * bw + x] = sum / count;
      }
    }
    bg = next;
  }
  const bgImage: Gray = { data: Uint8ClampedArray.from(bg), width: bw, height: bh };
  const flat = new Uint8ClampedArray(src.data.length);
  const hist = new Float64Array(256);
  for (let y = 0; y < src.height; y++) {
    const by = Math.min(bh - 1, Math.max(0, y / block - 0.5));
    for (let x = 0; x < src.width; x++) {
      const base = Math.max(24, sample(bgImage, Math.min(bw - 1, Math.max(0, x / block - 0.5)), by, 255));
      const v = Math.min(255, (src.data[y * src.width + x] / base) * 255);
      flat[y * src.width + x] = v;
      hist[flat[y * src.width + x]]++;
    }
  }
  // 하위 1%를 검정, 배경 밝기의 90%를 흰색으로 늘린다
  let acc = 0;
  let low = 0;
  while (low < 200 && (acc += hist[low]) < flat.length * 0.01) low++;
  const high = Math.max(low + 30, 225);
  for (let i = 0; i < flat.length; i++) flat[i] = ((flat[i] - low) * 255) / (high - low);
  return { data: flat, width: src.width, height: src.height };
}

export function sharpen(src: Gray, amount = 1.5): Gray {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) {
        for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) {
          sum += data[yy * w + xx];
          count++;
        }
      }
      const v = data[y * w + x];
      out[y * w + x] = v + amount * (v - sum / count);
    }
  }
  return { data: out, width: w, height: h };
}

/** 글줄이 수평에 가장 가까워지는 회전 각도를 찾는다 */
export function skewAngle(src: Gray, limit = 20): number {
  const small = shrink(src, 500);
  const threshold = Math.min(150, otsu(small.data));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) if (small.data[y * small.width + x] < threshold) (xs.push(x), ys.push(y));
  if (xs.length < 50) return 0;
  const size = small.width + small.height;
  const score = (degrees: number) => {
    const t = Math.tan((degrees * Math.PI) / 180);
    const rows = new Float64Array(size * 2);
    for (let i = 0; i < xs.length; i++) rows[Math.round(ys[i] + xs[i] * t) + size]++;
    let s = 0;
    for (let i = 1; i < rows.length; i++) s += (rows[i] - rows[i - 1]) ** 2;
    return s;
  };
  let best = 0;
  let bestScore = score(0) * 1.02;
  const search = (from: number, to: number, step: number) => {
    for (let a = from; a <= to; a += step) {
      const s = score(a);
      if (s > bestScore) {
        bestScore = s;
        best = a;
      }
    }
  };
  search(-limit, limit, 1);
  const center = best;
  search(center - 1, center + 1, 0.2);
  return Math.abs(best) < 0.15 ? 0 : best;
}

/** 글줄이 세로로 서 있는(90도 누운) 사진인지 추정한다 */
export function looksSideways(src: Gray): boolean {
  const { data, width, height } = shrink(src, 500);
  const threshold = Math.min(150, otsu(data));
  const rows = new Float64Array(height);
  const cols = new Float64Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[y * width + x] >= threshold) continue;
      rows[y]++;
      cols[x]++;
    }
  }
  // 글줄 사이의 빈 줄이 많은 쪽이 글줄 방향이다
  const gaps = (profile: Float64Array) => {
    const limit = Math.max(...profile) * 0.02;
    const first = profile.findIndex((v) => v > limit);
    const last = profile.findLastIndex((v) => v > limit);
    let empty = 0;
    for (let i = first; i <= last; i++) if (profile[i] <= limit) empty++;
    return empty / Math.max(1, last - first);
  };
  return gaps(cols) > gaps(rows);
}

export function crop(src: Gray, x: number, y: number, width: number, height: number): Gray {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const w = Math.max(1, Math.min(src.width - x0, Math.ceil(width)));
  const h = Math.max(1, Math.min(src.height - y0, Math.ceil(height)));
  const data = new Uint8ClampedArray(w * h);
  for (let r = 0; r < h; r++) data.set(src.data.subarray((y0 + r) * src.width + x0, (y0 + r) * src.width + x0 + w), r * w);
  return { data, width: w, height: h };
}

export function enlarge(src: Gray, scale: number): Gray {
  const width = Math.round(src.width * scale);
  const height = Math.round(src.height * scale);
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = sample(src, Math.min(src.width - 1, x / scale), Math.min(src.height - 1, y / scale), 255);
  return { data, width, height };
}

/** 번호 표가 있는 세로 띠에서 글자 줄의 위아래 위치를 찾는다. 여섯 열에 모두 잉크가 있는 줄만 센다 */
export function findRows(src: Gray, columns: number[], cellWidth: number, digitHeight: number): { top: number; bottom: number }[] {
  const half = Math.round(cellWidth * 0.6);
  const inked = (y: number) => {
    let count = 0;
    for (const cx of columns) {
      for (let x = Math.max(0, Math.round(cx) - half); x <= Math.min(src.width - 1, Math.round(cx) + half); x++) {
        if (src.data[y * src.width + x] < 128) {
          count++;
          break;
        }
      }
    }
    return count;
  };
  const rows: { top: number; bottom: number }[] = [];
  let top = -1;
  let full = false;
  for (let y = 0; y <= src.height; y++) {
    const count = y < src.height ? inked(y) : 0;
    if (count > 0) {
      if (top < 0) top = y;
      full ||= count === columns.length;
    } else if (top >= 0) {
      const height = y - top;
      if (full && height > digitHeight * 0.65 && height < digitHeight * 1.6) rows.push({ top, bottom: y });
      top = -1;
      full = false;
    }
  }
  return rows;
}
