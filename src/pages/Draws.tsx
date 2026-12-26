import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { sanitizeManualDraw } from '../core/backup';
import { drawTime, isValidNumber, lastDrawnRound } from '../core/lotto';
import { saveManualDraw } from '../data/repo';
import { refreshDraws, useApp } from '../state/app';
import { toast } from '../state/feedback';
import { go } from '../state/route';
import { drawDateText, won } from '../ui/format';
import { Balls, Page, Slip } from '../ui/parts';

const RULES = ['번호 6개 일치', '번호 5개와 보너스 일치', '번호 5개 일치', '번호 4개 일치', '번호 3개 일치'];

export function Draws({ round: param }: { round?: string }) {
  const { draws, judged, now, latestOfficial } = useApp();
  const last = lastDrawnRound(now);
  const round = Math.min(last, Math.max(1, Number(param) || latestOfficial || last));
  const [text, setText] = useState('');
  const draw = draws.get(round);
  const mine = judged.filter((j) => j.ticket.round === round);

  return (
    <Page title="회차별 당첨번호" back="#/home">
      <div class="stepper">
        <a class="icon-btn" href={`#/draws/${Math.max(1, round - 1)}`} aria-label="이전 회차" aria-disabled={round <= 1}>
          <ChevronLeft size={20} strokeWidth={1.75} />
        </a>
        <div class="stepper-now">
          <strong>{round}회</strong>
          <span>{drawDateText(round)}</span>
        </div>
        <a class="icon-btn" href={`#/draws/${Math.min(last, round + 1)}`} aria-label="다음 회차" aria-disabled={round >= last}>
          <ChevronRight size={20} strokeWidth={1.75} />
        </a>
      </div>
      <form
        class="search"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(text);
          if (Number.isInteger(n) && n >= 1 && n <= last) go(`draws/${n}`);
          else toast(`1회부터 ${last}회까지 조회할 수 있습니다`);
        }}
      >
        <input inputMode="numeric" aria-label="조회할 회차" placeholder="회차" value={text} onInput={(e) => setText(e.currentTarget.value.replace(/\D/g, '').slice(0, 4))} />
        <button class="btn">조회</button>
      </form>

      {draw ? (
        <>
          <section class="card">
            <Balls numbers={draw.numbers} bonus={draw.bonus} />
            {draw.manual && <p class="hint">직접 입력한 번호입니다. 공식 결과를 받으면 자동으로 바뀝니다</p>}
          </section>
          {!draw.manual && (
            <table class="table">
              <thead>
                <tr>
                  <th>등수</th>
                  <th>당첨 게임</th>
                  <th>1게임당 당첨금</th>
                </tr>
              </thead>
              <tbody>
                {RULES.map((rule, i) => (
                  <tr key={rule}>
                    <td>
                      {i + 1}등<small>{rule}</small>
                    </td>
                    <td>{draw.winners[i] === null ? '집계 중' : draw.winners[i]!.toLocaleString('ko-KR')}</td>
                    <td>{draw.prizes[i] === null ? '집계 중' : draw.prizes[i] ? won(draw.prizes[i]!) : '당첨 없음'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p class="hint">세금을 떼기 전 금액입니다</p>
        </>
      ) : (
        <ManualForm key={round} round={round} drawn={drawTime(round) <= now} />
      )}

      {mine.length > 0 && (
        <section>
          <h2>이 회차의 내 복권</h2>
          <div class="slips">
            {mine.map((j) => (
              <Slip key={j.ticket.id} item={j} draw={draw} href={`#/ticket/${j.ticket.id}`} />
            ))}
          </div>
        </section>
      )}
    </Page>
  );
}

function ManualForm({ round, drawn }: { round: number; drawn: boolean }) {
  const [values, setValues] = useState<string[]>(Array(7).fill(''));
  const { drawStatus } = useApp();
  if (!drawn) return <p class="muted">아직 추첨하지 않은 회차입니다</p>;
  const save = async () => {
    const nums = values.map(Number);
    const draw = nums.every(isValidNumber) ? sanitizeManualDraw({ round, numbers: nums.slice(0, 6), bonus: nums[6] }) : null;
    if (!draw) return toast('1에서 45 사이의 서로 다른 번호 7개를 입력하세요');
    await saveManualDraw(draw);
    toast(`${round}회 당첨번호를 저장했습니다`);
  };
  return (
    <section class="card">
      <h2>당첨번호를 아직 받지 못했습니다</h2>
      <p class="hint">다시 시도하거나 발표된 번호를 직접 입력하세요</p>
      <button class="btn btn-block" disabled={drawStatus === 'loading'} onClick={() => void refreshDraws()}>
        {drawStatus === 'loading' ? '확인하는 중' : '다시 시도'}
      </button>
      <div class="cells cells-7">
        {values.map((v, i) => (
          <input key={i} class="cell" inputMode="numeric" aria-label={i < 6 ? `당첨번호 ${i + 1}` : '보너스 번호'} placeholder={i === 6 ? '보너스' : ''} value={v} onInput={(e) => setValues(values.map((x, j) => (j === i ? e.currentTarget.value.replace(/\D/g, '').slice(0, 2) : x)))} />
        ))}
      </div>
      <button class="btn btn-primary btn-block" onClick={() => void save()}>
        직접 입력한 번호 저장
      </button>
    </section>
  );
}
