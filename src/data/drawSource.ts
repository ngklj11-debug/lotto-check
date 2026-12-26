/** 당첨번호 받기. 앱과 서비스 워커가 함께 쓴다. */
import { parseDrawFile } from '../core/draws';
import type { Draw } from '../core/lotto';
import { db } from './db';

const URL_PATH = `${import.meta.env.BASE_URL}data/draws.json`;
const CACHE_KEY = 'draws';
const RETRY_DELAYS = [0, 1500, 4000];

export interface DrawSnapshot {
  draws: Draw[];
  updatedAt: string;
  source: string;
}

function toSnapshot(file: unknown): DrawSnapshot {
  const draws = parseDrawFile(file);
  const { updatedAt, source } = file as { updatedAt: string; source: string };
  return { draws, updatedAt: String(updatedAt), source: String(source) };
}

/** 마지막으로 받아둔 당첨번호 (오프라인용) */
export async function cachedDraws(): Promise<DrawSnapshot | null> {
  try {
    const row = await db.meta.get(CACHE_KEY);
    return row ? toSnapshot(row.value) : null;
  } catch {
    return null;
  }
}

/** 최신 당첨번호를 받는다. 실패하면 간격을 두고 3번까지 시도한다 */
export async function fetchDraws(delays = RETRY_DELAYS): Promise<DrawSnapshot> {
  let lastError: unknown;
  for (const delay of delays) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      const res = await fetch(URL_PATH, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = await res.json();
      const snapshot = toSnapshot(file);
      await db.meta.put({ key: CACHE_KEY, value: file });
      return snapshot;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
