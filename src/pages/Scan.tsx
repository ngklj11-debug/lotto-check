import { Camera, Images, PenLine, ScanQrCode } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { contentKey } from '../core/lotto';
import { duplicateKind, type DuplicateKind } from '../core/ticket';
import { addTicket } from '../data/repo';
import { useApp } from '../state/app';
import { toast } from '../state/feedback';
import { go } from '../state/route';
import { enqueueFiles, photoOf, removeItem, retry, setDraft, useQueue, type ScanItem } from '../state/scanQueue';
import { DraftEditor, emptyDraft, finalize, hasUncertain, initialManualDraft } from '../ui/DraftEditor';
import { Page } from '../ui/parts';
import { PhotoButton } from '../ui/PhotoButtons';

const FAILURE = {
  'unreadable-file': '이 파일은 사진으로 열 수 없습니다',
  'not-lotto': '로또 6/45 용지의 QR이 아닙니다',
  'nothing-found': '번호를 찾지 못했습니다. 용지 전체가 보이도록 밝은 곳에서 다시 찍거나 직접 입력하세요',
  'ocr-unavailable': 'QR을 읽지 못했고 글자 인식 파일도 받지 못했습니다. 인터넷에 연결한 뒤 다시 시도하세요',
} as const;

export function Scan() {
  const queue = useQueue();
  const { tickets } = useApp();
  const [saving, setSaving] = useState(false);

  // 앞선 항목까지 포함해 같은 용지를 두 번 저장하지 않게 한다
  const entries = queue.map((item, index) => {
    const final = item.draft ? finalize(item.draft) : null;
    const earlier = queue.slice(0, index).flatMap((q) => {
      const f = q.draft && finalize(q.draft);
      return f ? [{ serial: f.serial, key: keyOf(f) }] : [];
    });
    return { item, final, duplicate: final ? duplicateKind(final, [...tickets, ...earlier]) : (null as DuplicateKind) };
  });
  const clean = entries.filter((e) => e.item.status === 'ready' && e.final && !e.duplicate && !hasUncertain(e.item.draft!));

  const save = async (list: typeof entries, allowSimilar = false) => {
    setSaving(true);
    let saved = 0;
    try {
      for (const { item, final } of list) {
        if (final && (await addTicket(final, await photoOf(item), allowSimilar))) {
          saved += 1;
          removeItem(item.id);
        }
      }
      toast(saved ? `복권 ${saved}장을 저장했습니다` : '이미 등록한 복권입니다');
      if (saved && saved === queue.length) go('box');
    } catch {
      toast('저장하지 못했습니다. 휴대폰 저장공간을 확인하세요');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title="복권 등록">
      <div class={queue.length ? 'scan-actions compact' : 'scan-actions'}>
        <a class="btn btn-primary btn-lg" href="#/scan/camera">
          <ScanQrCode size={20} strokeWidth={1.75} aria-hidden="true" />
          QR 스캔
        </a>
        <PhotoButton camera class="btn btn-lg" testId="camera-photo">
          <Camera size={20} strokeWidth={1.75} aria-hidden="true" />
          용지 촬영
        </PhotoButton>
        <PhotoButton class="btn btn-lg" testId="photos">
          <Images size={20} strokeWidth={1.75} aria-hidden="true" />
          사진 선택
        </PhotoButton>
        <a class="btn btn-lg" href="#/scan/manual">
          <PenLine size={20} strokeWidth={1.75} aria-hidden="true" />
          직접 입력
        </a>
      </div>
      {!queue.length && (
        <div
          class="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            enqueueFiles([...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/')));
          }}
        >
          <p>QR이 가장 정확합니다. QR이 훼손된 용지는 사진에서 인쇄된 번호를 읽습니다</p>
          <p class="muted">사진은 이 기기 안에서만 처리하며 외부로 보내지 않습니다</p>
        </div>
      )}
      {queue.length > 0 && (
        <div class="queue">
          {entries.map(({ item, final, duplicate }) => (
            <QueueCard key={item.id} item={item} duplicate={duplicate} canSave={Boolean(final)} saving={saving} onSave={(similar) => void save(entries.filter((e) => e.item.id === item.id), similar)} />
          ))}
        </div>
      )}
      {clean.length > 1 && (
        <div class="sticky-action">
          <button class="btn btn-primary btn-lg btn-block" disabled={saving} onClick={() => void save(clean)}>
            확인된 {clean.length}장 모두 저장
          </button>
        </div>
      )}
    </Page>
  );
}

function keyOf(f: NonNullable<ReturnType<typeof finalize>>): string {
  return contentKey(f.round, f.games);
}

function QueueCard({ item, duplicate, canSave, saving, onSave }: { item: ScanItem; duplicate: DuplicateKind; canSave: boolean; saving: boolean; onSave: (allowSimilar: boolean) => void }) {
  const busy = item.status === 'waiting' || item.status === 'qr' || item.status === 'ocr';
  const status = { waiting: '순서를 기다리는 중', qr: 'QR을 읽는 중', ocr: '인쇄된 번호를 읽는 중', failed: '인식 실패', ready: item.draft?.source === 'qr' ? 'QR로 인식' : item.draft?.source === 'ocr' ? '글자로 인식' : '직접 입력' }[item.status];
  const doubtful = item.draft && hasUncertain(item.draft);

  return (
    <article class="card queue-card" data-testid="queue-card" data-status={item.status}>
      <div class="queue-head">
        {item.preview && <img src={item.preview} alt="" />}
        <div>
          <strong>{status}</strong>
          <span>{item.name}</span>
        </div>
        <button class="text-btn" onClick={() => removeItem(item.id)}>
          제외
        </button>
      </div>
      {busy && <div class="progress" />}
      {item.status === 'failed' && (
        <>
          <p class="hint hint-warn">{FAILURE[item.reason!]}</p>
          <div class="btn-row">
            {item.reason === 'ocr-unavailable' && (
              <button class="btn" onClick={() => retry(item.id)}>
                다시 시도
              </button>
            )}
            {item.reason !== 'unreadable-file' && (
              <button class="btn" onClick={() => setDraft(item.id, emptyDraft())}>
                직접 입력
              </button>
            )}
          </div>
        </>
      )}
      {item.draft && item.status === 'ready' && (
        <>
          <DraftEditor draft={item.draft} onChange={(d) => setDraft(item.id, d)} />
          {duplicate === 'same' && <p class="hint hint-warn">이미 등록한 용지입니다</p>}
          {duplicate === 'similar' && <p class="hint hint-warn">회차와 번호가 같은 복권이 이미 있습니다. 다른 용지라면 따로 저장하세요</p>}
          <button class="btn btn-primary btn-block" disabled={!canSave || saving || duplicate === 'same'} onClick={() => onSave(duplicate === 'similar')}>
            {duplicate === 'similar' ? '다른 용지로 저장' : doubtful ? '확인했습니다, 저장' : '저장'}
          </button>
        </>
      )}
    </article>
  );
}

export function ManualEntry() {
  const [draft, setLocal] = useState(initialManualDraft);
  const { tickets } = useApp();
  const final = finalize(draft);
  const duplicate = final ? duplicateKind(final, tickets) : null;
  return (
    <Page title="직접 입력" back="#/scan">
      <section class="card">
        <DraftEditor draft={draft} onChange={setLocal} />
        {duplicate && <p class="hint hint-warn">회차와 번호가 같은 복권이 이미 있습니다</p>}
      </section>
      <div class="sticky-action">
        <button
          class="btn btn-primary btn-lg btn-block"
          disabled={!final}
          onClick={async () => {
            if (!final) return;
            await addTicket(final, null, true);
            toast('복권을 저장했습니다');
            go('box', true);
          }}
        >
          {duplicate ? '다른 용지로 저장' : '저장'}
        </button>
      </div>
    </Page>
  );
}
