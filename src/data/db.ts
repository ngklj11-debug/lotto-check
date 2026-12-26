import Dexie, { type Table } from 'dexie';
import type { ManualDraw, Pick } from '../core/backup';
import type { Ticket } from '../core/ticket';

export interface PhotoRow {
  id: string;
  blob: Blob;
}
export interface MetaRow {
  key: string;
  value: unknown;
}

export const DB_NAME = 'lotto-check';

/** 구조를 바꿀 때는 version(1)을 고치지 말고 version(2)를 추가한다. 기존 기록이 그대로 옮겨진다 */
class LottoDb extends Dexie {
  tickets!: Table<Ticket, string>;
  photos!: Table<PhotoRow, string>;
  manualDraws!: Table<ManualDraw, number>;
  picks!: Table<Pick, string>;
  /** 마지막으로 받은 당첨번호 파일, 알림을 보낸 회차 등 */
  meta!: Table<MetaRow, string>;

  constructor() {
    super(DB_NAME);
    this.version(1).stores({ tickets: 'id, round, key, createdAt', photos: 'id', manualDraws: 'round', meta: 'key' });
    this.version(2).stores({ picks: 'id, createdAt' });
  }
}

export const db = new LottoDb();
