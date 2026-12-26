import { ChevronRight, Dices, Images, ScanQrCode } from 'lucide-preact';
import { drawTime, lastDrawnRound, upcomingRound } from '../core/lotto';
import { isSettled, summarize } from '../core/stats';
import { refreshDraws, useApp } from '../state/app';
import { dateText, drawDateText, percent, remaining, won, wonShort } from '../ui/format';
import { Balls } from '../ui/parts';
import { PhotoButton } from '../ui/PhotoButtons';

export function Home() {
  const { draws, judged, drawStatus, latestOfficial, now } = useApp();
  const drawn = lastDrawnRound(now);
  const latest = draws.get(draws.has(drawn) ? drawn : latestOfficial);
  const next = upcomingRound(now);
  const total = summarize(judged);
  const mine = latest ? judged.filter((j) => j.ticket.round === latest.round) : [];
  const mineSum = summarize(mine);
  const late = latest && latest.round < drawn;

  return (
    <main class="page home">
      <h1 class="sr-only">로또 확인</h1>
      <section class="hero" aria-label="최신 당첨번호">
        {latest ? (
          <>
            <a class="hero-head" href={`#/draws/${latest.round}`}>
              <h2>{latest.round}회 당첨번호</h2>
              <span>{drawDateText(latest.round)}</span>
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <Balls numbers={latest.numbers} bonus={latest.bonus} />
            <p class="hero-prize">
              {latest.prizes[0] ? (
                <>
                  1등 {latest.winners[0]}게임, 1인당 <strong>{wonShort(latest.prizes[0])}</strong>
                </>
              ) : (
                '당첨금 집계 중'
              )}
            </p>
            {mine.length > 0 && (
              <a class={`mine ${mineSum.won || mine.some((j) => j.result.state === 'won') ? 'mine-won' : ''}`} href={`#/box/round/${latest.round}`}>
                <span>내 복권 {mine.length}장</span>
                <strong>{mine.some((j) => j.result.state === 'won') ? (mineSum.won ? `${won(mineSum.won)} 당첨` : '당첨, 금액 집계 중') : '낙첨'}</strong>
              </a>
            )}
          </>
        ) : (
          <p class="muted">{drawStatus === 'error' ? '당첨번호를 받지 못했습니다' : '당첨번호를 불러오는 중'}</p>
        )}
        {drawStatus === 'error' && (
          <div class="notice" role="alert">
            <span>{latest ? `새 당첨번호를 확인하지 못했습니다. ${latest.round}회까지 저장된 번호로 표시합니다` : '인터넷 연결을 확인하고 다시 시도하세요'}</span>
            <button class="text-btn" onClick={() => void refreshDraws()}>
              다시 시도
            </button>
          </div>
        )}
        {late && drawStatus !== 'error' && (
          <div class="notice">
            <span>{drawn}회 결과를 기다리는 중입니다</span>
            <a class="text-btn" href={`#/draws/${drawn}`}>
              직접 입력
            </a>
          </div>
        )}
      </section>

      <section class="actions" aria-label="복권 등록">
        <a class="btn btn-primary btn-lg" href="#/scan/camera">
          <ScanQrCode size={20} strokeWidth={1.75} aria-hidden="true" />
          QR 스캔
        </a>
        <PhotoButton class="btn btn-lg" testId="home-photos">
          <Images size={20} strokeWidth={1.75} aria-hidden="true" />
          사진 등록
        </PhotoButton>
      </section>

      <a class="row-link" href="#/pick">
        <Dices size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>번호 생성</span>
        <ChevronRight class="end" size={18} strokeWidth={1.75} aria-hidden="true" />
      </a>

      <a class="next" href="#/box/state/waiting">
        <span class="next-label">{next}회 추첨까지</span>
        <strong>{remaining(drawTime(next) - now)}</strong>
        <span class="next-date">{dateText(new Date(drawTime(next)).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }))} 20:35</span>
      </a>

      <section class="figures" aria-label="내 기록">
        <a class="figure" href="#/box/state/waiting">
          <span>당첨 대기</span>
          <strong data-testid="waiting">{total.waiting}건</strong>
        </a>
        <a class="figure" href="#/stats">
          <span>누적 구매금액</span>
          <strong data-testid="spent">{wonShort(total.spent)}</strong>
        </a>
        <a class="figure" href="#/box/state/won">
          <span>누적 당첨금</span>
          <strong data-testid="won">{wonShort(total.won)}</strong>
        </a>
        <a class="figure" href="#/stats">
          <span>수익률</span>
          <strong data-testid="roi" class={total.net > 0 ? 'gain' : total.net < 0 ? 'loss' : ''}>
            {total.roi === null ? '기록 없음' : percent(total.roi)}
          </strong>
        </a>
      </section>
      {total.unclaimed > 0 && (
        <a class="row-link" href="#/box/state/unclaimed">
          <span>아직 수령하지 않은 당첨 복권</span>
          <strong>{total.unclaimed}장</strong>
          <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
        </a>
      )}
      {judged.some((j) => !isSettled(j)) && judged.some(isSettled) && <p class="hint">수익률은 추첨이 끝난 복권만으로 계산합니다</p>}
    </main>
  );
}
