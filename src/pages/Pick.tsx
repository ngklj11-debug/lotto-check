import { liveQuery } from 'dexie';
import { useEffect, useState } from 'preact/hooks';
import type { Pick as SavedPick } from '../core/backup';
import { generateGames, MAX_INCLUDE } from '../core/generate';
import { ballColor, SLOTS } from '../core/lotto';
import { db } from '../data/db';
import { confirmDialog, toast } from '../state/feedback';
import { go } from '../state/route';
import { prefillManual } from '../ui/DraftEditor';
import { Page, Segmented } from '../ui/parts';

type Mark = 'include' | 'exclude';

export function Pick() {
  const [count, setCount] = useState('5');
  const [marks, setMarks] = useState<ReadonlyMap<number, Mark>>(new Map());
  const [games, setGames] = useState<number[][]>([]);
  const [saved, setSaved] = useState<SavedPick[]>([]);
  useEffect(() => {
    const sub = liveQuery(() => db.picks.orderBy('createdAt').reverse().toArray()).subscribe(setSaved);
    return () => sub.unsubscribe();
  }, []);

  const chosen = (mark: Mark) => [...marks].filter(([, m]) => m === mark).map(([n]) => n);

  // 누를 때마다 포함, 제외, 해제 순서로 바뀐다
  const toggle = (n: number) => {
    const next = new Map(marks);
    const now = marks.get(n);
    if (!now && chosen('include').length < MAX_INCLUDE) next.set(n, 'include');
    else if (now !== 'exclude') next.set(n, 'exclude');
    else next.delete(n);
    setMarks(next);
  };

  const generate = () => {
    const made = generateGames(Number(count), chosen('include'), chosen('exclude'));
    setGames(made);
    if (!made.length) toast('뽑을 번호가 모자랍니다. 제외한 번호를 줄이세요');
    else if (made.length < Number(count)) toast(`이 조건으로는 ${made.length}게임만 만들 수 있습니다`);
  };

  const save = async () => {
    await db.picks.add({ id: crypto.randomUUID(), createdAt: Date.now(), games });
    setGames([]);
    toast('번호를 저장했습니다');
  };

  return (
    <Page title="번호 생성" back="#/home">
      <section class="card">
        <div class="section-head">
          <h2>게임 수</h2>
          <Segmented label="게임 수" value={count} onChange={setCount} options={['1', '2', '3', '4', '5'].map((n) => [n, n])} />
        </div>
        <details>
          <summary>
            포함·제외할 번호{marks.size > 0 && ` (포함 ${chosen('include').length}, 제외 ${chosen('exclude').length})`}
          </summary>
          <p class="hint">한 번 누르면 포함(최대 {MAX_INCLUDE}개), 두 번 누르면 제외됩니다</p>
          <div class="freq pick-grid">
            {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
              const mark = marks.get(n);
              return (
                <button key={n} class={`pick ${mark ?? ''}`} aria-label={`${n}번${mark ? (mark === 'include' ? ' 포함' : ' 제외') : ''}`} onClick={() => toggle(n)}>
                  {n}
                </button>
              );
            })}
          </div>
          {marks.size > 0 && (
            <button class="text-btn" onClick={() => setMarks(new Map())}>
              모두 해제
            </button>
          )}
        </details>
        {games.length > 0 && <Games games={games} testId="made" />}
        <button class={`btn btn-lg btn-block ${games.length ? '' : 'btn-primary'}`} onClick={generate}>
          {games.length ? '다시 만들기' : '번호 만들기'}
        </button>
        {games.length > 0 && (
          <button class="btn btn-primary btn-lg btn-block" onClick={() => void save()}>
            이 번호 저장
          </button>
        )}
        <p class="hint">무작위로 뽑습니다. 어떤 번호를 골라도 당첨 확률은 같습니다</p>
      </section>

      {saved.length > 0 && (
        <section>
          <h2>저장한 번호</h2>
          {saved.map((pick) => (
            <article class="card" key={pick.id} data-testid="saved-pick">
              <p class="hint">{new Date(pick.createdAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}</p>
              <Games games={pick.games} />
              <div class="btn-row">
                <button
                  class="btn btn-quiet-danger"
                  onClick={async () => {
                    if (await confirmDialog({ title: '저장한 번호를 삭제할까요?', body: '보관함의 복권은 지워지지 않습니다.', action: '삭제', danger: true })) await db.picks.delete(pick.id);
                  }}
                >
                  삭제
                </button>
                <button
                  class="btn"
                  onClick={() => {
                    prefillManual(pick.games);
                    go('scan/manual');
                  }}
                >
                  구매한 복권으로 등록
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </Page>
  );
}

function Games({ games, testId }: { games: number[][]; testId?: string }) {
  return (
    <div class="made" data-testid={testId}>
      {games.map((numbers, i) => (
        <div class="made-game" key={i}>
          <span class="slip-slot">{SLOTS[i]}</span>
          {numbers.map((n) => (
            <span key={n} class={`ball ball-${ballColor(n)}`}>
              {n}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
