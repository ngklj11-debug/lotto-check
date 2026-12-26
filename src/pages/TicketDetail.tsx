import { useState } from 'preact/hooks';
import { contentKey, estimateTax } from '../core/lotto';
import { deletePhoto, deleteTicket, updateTicket } from '../data/repo';
import { useApp } from '../state/app';
import { confirmDialog, toast } from '../state/feedback';
import { go } from '../state/route';
import { DraftEditor, draftFromTicket, finalize } from '../ui/DraftEditor';
import { won } from '../ui/format';
import { Balls, Empty, Page, Photo, Slip } from '../ui/parts';
import type { ScanDraft } from '../scan/types';

const SOURCE = { qr: 'QR', ocr: '글자 인식', manual: '직접 입력' };

export function TicketDetail({ id }: { id: string }) {
  const { judged, draws, ready } = useApp();
  const [draft, setDraft] = useState<ScanDraft | null>(null);
  const item = judged.find((j) => j.ticket.id === id);
  if (!item) return <Page title="복권" back="#/box">{ready && <Empty title="삭제된 복권입니다" />}</Page>;
  const { ticket, result } = item;
  const draw = draws.get(ticket.round);

  if (draft) {
    const final = finalize(draft);
    return (
      <Page title="복권 수정">
        <section class="card">
          <DraftEditor draft={draft} onChange={setDraft} />
        </section>
        <div class="sticky-action btn-row">
          <button class="btn btn-lg" onClick={() => setDraft(null)}>
            취소
          </button>
          <button
            class="btn btn-primary btn-lg"
            disabled={!final}
            onClick={async () => {
              if (!final) return;
              await updateTicket({ ...ticket, ...final, key: contentKey(final.round, final.games) });
              setDraft(null);
              toast('수정했습니다');
            }}
          >
            저장
          </button>
        </div>
      </Page>
    );
  }

  const tax = result.matches.reduce((sum, m) => sum + estimateTax(m.prize ?? 0), 0);
  return (
    <Page title={`${ticket.round}회 복권`} back="#/box">
      {draw && <Balls numbers={draw.numbers} bonus={draw.bonus} size="sm" />}
      <Slip item={item} draw={draw} />
      <dl class="facts">
        <div>
          <dt>구매금액</dt>
          <dd>{won(ticket.amount)}</dd>
        </div>
        <div>
          <dt>등록 방법</dt>
          <dd>{SOURCE[ticket.source]}</dd>
        </div>
        <div>
          <dt>등록일</dt>
          <dd>{new Date(ticket.createdAt).toLocaleDateString('ko-KR')}</dd>
        </div>
        {tax > 0 && (
          <div>
            <dt>세금을 뺀 예상 수령액</dt>
            <dd>{won(result.prize - tax)}</dd>
          </div>
        )}
      </dl>
      {result.state === 'won' && (
        <label class="switch-row">
          <span>당첨금 수령 완료</span>
          <input type="checkbox" role="switch" checked={ticket.claimed} onChange={(e) => void updateTicket({ ...ticket, claimed: e.currentTarget.checked })} />
        </label>
      )}
      {ticket.photoId && (
        <section>
          <h2>원본 사진</h2>
          <Photo photoId={ticket.photoId} alt={`${ticket.round}회 용지 사진`} />
          <button
            class="btn"
            onClick={async () => {
              if (await confirmDialog({ title: '사진을 삭제할까요?', body: '복권 기록은 남고 사진만 지워집니다.', action: '사진 삭제', danger: true })) await deletePhoto(ticket);
            }}
          >
            사진 삭제
          </button>
        </section>
      )}
      <div class="btn-row">
        <button class="btn btn-lg" onClick={() => setDraft(draftFromTicket(ticket))}>
          수정
        </button>
        <button
          class="btn btn-lg btn-quiet-danger"
          onClick={async () => {
            if (!(await confirmDialog({ title: '이 복권을 삭제할까요?', body: '기록과 사진이 함께 지워지며 되돌릴 수 없습니다.', action: '삭제', danger: true }))) return;
            await deleteTicket(ticket);
            toast('삭제했습니다');
            go('box', true);
          }}
        >
          삭제
        </button>
      </div>
    </Page>
  );
}
