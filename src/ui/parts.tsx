import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ballColor, claimDeadline, MODE_LABEL, SLOTS, type Draw } from '../core/lotto';
import type { Judged } from '../core/stats';
import { db } from '../data/db';
import { dateText, drawDateText, wonShort } from './format';

export function Balls({ numbers, bonus, size = 'md' }: { numbers: number[]; bonus: number; size?: 'sm' | 'md' }) {
  return (
    <div class={`balls balls-${size}`} role="img" aria-label={`당첨번호 ${numbers.join(', ')}, 보너스 ${bonus}`}>
      {numbers.map((n) => (
        <span key={n} class={`ball ball-${ballColor(n)}`}>
          {n}
        </span>
      ))}
      <span class="plus">+</span>
      <span class={`ball ball-${ballColor(bonus)}`}>{bonus}</span>
    </div>
  );
}

const STATE_LABEL = { pending: '추첨 전', checking: '결과 확인 중', won: '당첨', lost: '낙첨' } as const;

export function resultText({ result }: Judged): string {
  if (result.state !== 'won') return STATE_LABEL[result.state];
  if (result.prizeUnknown) return `${result.bestRank}등, 당첨금 집계 중`;
  return `${result.bestRank}등 ${wonShort(result.prize)}`;
}

/** 감열지 용지를 닮은 복권 카드. 맞은 번호에만 공 색을 칠한다 */
export function Slip({ item, draw, href }: { item: Judged; draw: Draw | undefined; href?: string }) {
  const { ticket, result } = item;
  const body = (
    <>
      <div class="slip-head">
        <span class="slip-round">{ticket.round}회</span>
        <span class="slip-date">{drawDateText(ticket.round)}</span>
        <span class={`state state-${result.state}`}>{resultText(item)}</span>
      </div>
      <div class="slip-games">
        {ticket.games.map((game, i) => {
          const match = result.matches[i];
          return (
            <div class="slip-game" key={i}>
              <span class="slip-slot">{SLOTS[i]}</span>
              <span class="slip-mode">{game.mode === 'unknown' ? '' : MODE_LABEL[game.mode]}</span>
              <span class="slip-numbers">
                {game.numbers.map((n) => {
                  const hit = draw?.numbers.includes(n);
                  const bonus = draw?.bonus === n && match?.hits.length === 5;
                  return (
                    <span key={n} class={hit ? `num hit ball-${ballColor(n)}` : bonus ? 'num bonus' : 'num'} title={bonus ? '보너스 번호 일치' : undefined}>
                      {String(n).padStart(2, '0')}
                    </span>
                  );
                })}
              </span>
              <span class="slip-rank">{match ? (match.rank ? `${match.rank}등` : '') : ''}</span>
            </div>
          );
        })}
      </div>
      {result.state === 'won' && (
        <div class="slip-foot">
          <span>{ticket.claimed ? '수령 완료' : `미수령, 지급기한 ${dateText(claimDeadline(ticket.round))} 무렵`}</span>
        </div>
      )}
    </>
  );
  const cls = `slip slip-${result.state}`;
  return href ? (
    <a class={cls} href={href} data-testid="slip">
      {body}
    </a>
  ) : (
    <article class={cls}>{body}</article>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div class="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Page({ title, back, actions, children }: { title: string; back?: string; actions?: ComponentChildren; children: ComponentChildren }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main class="page">
      <header class="page-head">
        {back && (
          <a class="back" href={back} aria-label="뒤로">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </a>
        )}
        <h1>{title}</h1>
        {actions}
      </header>
      {children}
    </main>
  );
}

export function Empty({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <p class="empty-title">{title}</p>
      {children}
    </div>
  );
}

export function Photo({ photoId, alt }: { photoId: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let current: string | null = null;
    let alive = true;
    void db.photos.get(photoId).then((row) => {
      if (!alive) return;
      if (!row) return setMissing(true);
      current = URL.createObjectURL(row.blob);
      setUrl(current);
    });
    return () => {
      alive = false;
      if (current) URL.revokeObjectURL(current);
    };
  }, [photoId]);
  if (missing) return <p class="muted">사진을 찾을 수 없습니다</p>;
  return url ? <img class="photo" src={url} alt={alt} /> : <div class="photo photo-loading" />;
}
