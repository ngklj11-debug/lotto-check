import type { GameMode } from '../core/lotto';
import type { TicketSource } from '../core/ticket';

export interface DraftGame {
  mode: GameMode;
  numbers: (number | null)[];
  /** 칸별로 인식이 불확실한지 */
  uncertain: boolean[];
}

/** 인식 결과. 저장 전에 사용자가 확인하고 고친다 */
export interface ScanDraft {
  source: TicketSource;
  round: number | null;
  roundUncertain: boolean;
  games: DraftGame[];
  amount: number | null;
  serial: string | null;
}

export interface Gray {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}
export type Quad = [Point, Point, Point, Point];
