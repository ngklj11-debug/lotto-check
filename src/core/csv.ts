import { drawDate, MODE_LABEL, SLOTS } from './lotto';
import type { Judged } from './stats';

const STATE = { pending: '대기', checking: '확인 중', won: '당첨', lost: '낙첨' };

/** 게임 1개가 1행. 엑셀에서 한글이 깨지지 않도록 BOM을 붙인다 */
export function toCsv(items: Judged[]): string {
  const rows: (string | number)[][] = [['회차', '추첨일', '게임', '구분', '번호1', '번호2', '번호3', '번호4', '번호5', '번호6', '상태', '등수', '당첨금', '복권 구매금액', '수령']];
  for (const { ticket, result } of items) {
    ticket.games.forEach((game, i) => {
      const match = result.matches[i];
      const state = match ? (match.rank ? '당첨' : '낙첨') : STATE[result.state];
      rows.push([
        ticket.round,
        drawDate(ticket.round),
        SLOTS[i],
        MODE_LABEL[game.mode],
        ...game.numbers,
        state,
        match?.rank ? `${match.rank}등` : '',
        match ? (match.prize ?? '미확정') : '',
        // 같은 복권의 금액이 중복 합산되지 않도록 첫 행에만 적는다
        i === 0 ? ticket.amount : '',
        match?.rank ? (ticket.claimed ? '완료' : '미수령') : '',
      ]);
    });
  }
  return '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
}
