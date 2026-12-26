/** 등록 대기 중인 사진과 인식 결과. 저장하거나 지울 때까지 화면을 옮겨도 남는다 */
import { useSyncExternalStore } from 'preact/compat';
import { compressPhoto, draftFromQr, recognizeFile, type ScanFailure } from '../scan/recognize';
import type { QrTicket } from '../core/qr';
import type { ScanDraft } from '../scan/types';
import { getSettings } from './settings';

export interface ScanItem {
  id: string;
  name: string;
  file: Blob | null;
  preview: string | null;
  status: 'waiting' | 'qr' | 'ocr' | 'ready' | 'failed';
  draft: ScanDraft | null;
  reason: ScanFailure | null;
}

let items: ScanItem[] = [];
let running = false;
const listeners = new Set<() => void>();

function update(next: ScanItem[]): void {
  items = next;
  listeners.forEach((fn) => fn());
}
const patch = (id: string, change: Partial<ScanItem>) => update(items.map((it) => (it.id === id ? { ...it, ...change } : it)));

export const getQueue = () => items;

export function useQueue(): ScanItem[] {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getQueue);
}

async function run(): Promise<void> {
  if (running) return;
  running = true;
  try {
    let next: ScanItem | undefined;
    while ((next = items.find((it) => it.status === 'waiting'))) {
      const { id, file } = next;
      patch(id, { status: 'qr' });
      const result = await recognizeFile(file!, (status) => patch(id, { status }));
      patch(id, result.ok ? { status: 'ready', draft: result.draft } : { status: 'failed', reason: result.reason });
    }
  } finally {
    running = false;
  }
}

export function enqueueFiles(files: Iterable<File>): void {
  const added = [...files].map<ScanItem>((file) => ({ id: crypto.randomUUID(), name: file.name, file, preview: URL.createObjectURL(file), status: 'waiting', draft: null, reason: null }));
  update([...items, ...added]);
  void run();
}

export function enqueueQr(ticket: QrTicket, photo: Blob | null): void {
  update([...items, { id: crypto.randomUUID(), name: `${ticket.round}회 QR`, file: photo, preview: photo && URL.createObjectURL(photo), status: 'ready', draft: draftFromQr(ticket), reason: null }]);
}

export function setDraft(id: string, draft: ScanDraft): void {
  patch(id, { draft, status: 'ready' });
}

export function retry(id: string): void {
  patch(id, { status: 'waiting', reason: null });
  void run();
}

export function removeItem(id: string): void {
  const item = items.find((it) => it.id === id);
  if (item?.preview) URL.revokeObjectURL(item.preview);
  update(items.filter((it) => it.id !== id));
}

export async function photoOf(item: ScanItem): Promise<Blob | null> {
  return getSettings().keepPhotos && item.file ? compressPhoto(item.file) : null;
}
