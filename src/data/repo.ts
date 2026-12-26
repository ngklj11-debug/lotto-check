import { buildBackup, type BackupPhoto, type ManualDraw, type ParsedBackup } from '../core/backup';
import { createTicket, duplicateKind, type Ticket, type TicketDraft } from '../core/ticket';
import { db } from './db';

export async function addTicket(draft: TicketDraft, photo: Blob | null, allowSimilar = false): Promise<Ticket | null> {
  // 저장공간이 부족할 때 브라우저가 기록을 지우지 않도록 요청한다
  void globalThis.navigator?.storage?.persist?.();
  return db.transaction('rw', db.tickets, db.photos, async () => {
    const kind = duplicateKind(draft, await db.tickets.where('round').equals(draft.round).toArray());
    if (kind === 'same' || (kind === 'similar' && !allowSimilar)) return null;
    const photoId = photo ? crypto.randomUUID() : null;
    const ticket = createTicket(draft, photoId);
    if (photo && photoId) await db.photos.add({ id: photoId, blob: photo });
    await db.tickets.add(ticket);
    return ticket;
  });
}

export async function updateTicket(ticket: Ticket): Promise<void> {
  await db.tickets.put(ticket);
}

export async function deleteTicket(ticket: Ticket): Promise<void> {
  await db.transaction('rw', db.tickets, db.photos, async () => {
    await db.tickets.delete(ticket.id);
    if (ticket.photoId) await db.photos.delete(ticket.photoId);
  });
}

export async function deletePhoto(ticket: Ticket): Promise<void> {
  await db.transaction('rw', db.tickets, db.photos, async () => {
    if (ticket.photoId) await db.photos.delete(ticket.photoId);
    await db.tickets.update(ticket.id, { photoId: null });
  });
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

function fromDataUrl(data: string): Blob {
  const [head, body] = data.split(',');
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
}

export async function exportBackup(includePhotos: boolean): Promise<string> {
  const [tickets, manualDraws, picks] = await Promise.all([db.tickets.toArray(), db.manualDraws.toArray(), db.picks.toArray()]);
  const photos: BackupPhoto[] = [];
  if (includePhotos) {
    for (const row of await db.photos.toArray()) photos.push({ id: row.id, data: await toDataUrl(row.blob) });
  }
  return JSON.stringify(buildBackup(tickets, manualDraws, photos, picks));
}

export interface RestoreResult {
  added: number;
  existing: number;
}

/** replace = 지금 기록을 지우고 백업으로 교체, merge = 없는 복권만 추가 */
export async function restoreBackup(backup: ParsedBackup, mode: 'merge' | 'replace'): Promise<RestoreResult> {
  const photos = backup.photos.map((p) => ({ id: p.id, blob: fromDataUrl(p.data) }));
  const photoIds = new Set(photos.map((p) => p.id));
  return db.transaction('rw', db.tickets, db.photos, db.manualDraws, db.picks, async () => {
    if (mode === 'replace') await Promise.all([db.tickets.clear(), db.photos.clear(), db.manualDraws.clear(), db.picks.clear()]);
    const current = await db.tickets.toArray();
    const ids = new Set(current.map((t) => t.id));
    const fresh = backup.tickets.filter((t) => !ids.has(t.id) && duplicateKind(t, current) !== 'same').map((t) => (t.photoId && !photoIds.has(t.photoId) ? { ...t, photoId: null } : t));
    const wanted = new Set(fresh.map((t) => t.photoId));
    await db.tickets.bulkPut(fresh);
    await db.photos.bulkPut(photos.filter((p) => wanted.has(p.id)));
    await db.manualDraws.bulkPut(backup.manualDraws);
    await db.picks.bulkPut(backup.picks);
    return { added: fresh.length, existing: backup.tickets.length - fresh.length };
  });
}

export async function saveManualDraw(draw: ManualDraw): Promise<void> {
  await db.manualDraws.put(draw);
}

export async function clearAll(): Promise<void> {
  await db.transaction('rw', db.tickets, db.photos, db.manualDraws, db.picks, async () => {
    await Promise.all([db.tickets.clear(), db.photos.clear(), db.manualDraws.clear(), db.picks.clear()]);
  });
}
