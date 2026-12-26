import { drawDate } from '../core/lotto';

const DAYS = '일월화수목금토';

export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/** 1억 이상은 억·만 단위로 줄인다 */
export function wonShort(n: number): string {
  const abs = Math.abs(n);
  if (abs < 100_000_000) return won(n);
  const eok = Math.floor(abs / 100_000_000);
  const man = Math.floor((abs % 100_000_000) / 10_000);
  return `${n < 0 ? '-' : ''}${eok.toLocaleString('ko-KR')}억${man ? ` ${man.toLocaleString('ko-KR')}만` : ''}원`;
}

/** 차트 눈금처럼 자리가 좁은 곳에 쓴다 */
export function wonAxis(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toLocaleString('ko-KR')}억`;
  return n >= 10_000 ? `${(n / 10_000).toLocaleString('ko-KR')}만` : n.toLocaleString('ko-KR');
}

export const signedWon = (n: number) => (n > 0 ? `+${wonShort(n)}` : wonShort(n));
export const percent = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('ko-KR', { maximumFractionDigits: Math.abs(n) < 1000 ? 1 : 0 })}%`;

export function dateText(iso: string): string {
  const day = DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  return `${iso.replaceAll('-', '.')} (${day})`;
}
export const drawDateText = (round: number) => dateText(drawDate(round));

export function remaining(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  if (d) return `${d}일 ${h}시간`;
  return h ? `${h}시간 ${minutes % 60}분` : `${minutes % 60}분`;
}

export function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileDate = () => new Date().toLocaleDateString('sv-SE').replaceAll('-', '');
