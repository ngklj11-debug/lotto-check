/** 인식 결과 확인, 직접 입력, 등록한 복권 수정에 함께 쓰는 입력 양식 */
import { useRef } from 'preact/hooks';
import { isPlausibleRound, MAX_GAMES, MODE_LABEL, numberIssues, SLOTS, upcomingRound, type GameMode } from '../core/lotto';
import { defaultAmount, type TicketDraft } from '../core/ticket';
import type { DraftGame, ScanDraft } from '../scan/types';
import { drawDateText } from './format';

export const emptyGame = (mode: GameMode = 'manual'): DraftGame => ({ mode, numbers: Array(6).fill(null), uncertain: Array(6).fill(false) });

export const emptyDraft = (): ScanDraft => ({ source: 'manual', round: upcomingRound(), roundUncertain: false, games: [emptyGame()], amount: 1000, serial: null });

let prefill: number[][] | null = null;

/** 생성한 번호를 직접 입력 화면에 미리 채운다 */
export function prefillManual(games: number[][]): void {
  prefill = games;
}

export function initialManualDraft(): ScanDraft {
  const games = prefill;
  prefill = null;
  if (!games) return emptyDraft();
  const round = upcomingRound();
  return { ...emptyDraft(), round, games: games.map((numbers) => ({ ...emptyGame(), numbers: [...numbers] })), amount: defaultAmount(round, games.length) };
}

export function draftFromTicket(t: TicketDraft): ScanDraft {
  return { ...t, roundUncertain: false, games: t.games.map((g) => ({ mode: g.mode, numbers: [...g.numbers], uncertain: Array(6).fill(false) })) };
}

export function hasUncertain(d: ScanDraft): boolean {
  return d.roundUncertain || d.games.some((g) => g.uncertain.some(Boolean));
}

/** 저장할 수 있으면 복권 값, 아니면 null */
export function finalize(d: ScanDraft): TicketDraft | null {
  if (!isPlausibleRound(d.round) || !d.games.length || d.amount === null) return null;
  if (d.games.some((g) => numberIssues(g.numbers).some(Boolean))) return null;
  return { source: d.source, serial: d.serial, round: d.round, amount: d.amount, games: d.games.map((g) => ({ mode: g.mode, numbers: (g.numbers as number[]).toSorted((a, b) => a - b) })) };
}

function issueText(game: DraftGame): string | null {
  const issues = numberIssues(game.numbers);
  if (issues.includes('range')) return '번호는 1에서 45 사이여야 합니다';
  if (issues.includes('duplicate')) return '같은 번호가 두 번 있습니다';
  const missing = issues.filter((i) => i === 'missing').length;
  if (missing) return `번호 ${missing}개가 비어 있습니다`;
  const doubt = game.uncertain.filter(Boolean).length;
  return doubt ? `표시된 번호 ${doubt}개를 용지와 비교하세요` : null;
}

const toNumber = (text: string, max: number) => {
  const digits = text.replace(/\D/g, '').slice(0, max);
  return digits ? Number(digits) : null;
};

export function DraftEditor({ draft, onChange }: { draft: ScanDraft; onChange: (d: ScanDraft) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const setGame = (index: number, game: DraftGame) => onChange({ ...draft, games: draft.games.map((g, i) => (i === index ? game : g)) });
  const resize = (games: DraftGame[]) => onChange({ ...draft, games, amount: defaultAmount(draft.round ?? upcomingRound(), games.length) });

  const onNumber = (gi: number, ni: number, input: HTMLInputElement) => {
    const value = toNumber(input.value, 2);
    input.value = value === null ? '' : String(input.value.replace(/\D/g, '').slice(0, 2));
    const game = draft.games[gi];
    setGame(gi, { ...game, numbers: game.numbers.map((n, i) => (i === ni ? value : n)), uncertain: game.uncertain.map((u, i) => (i === ni ? false : u)) });
    // 두 자리를 채우면 다음 칸으로 넘어간다
    if (input.value.length === 2 && document.activeElement === input) {
      const cells = [...root.current!.querySelectorAll<HTMLInputElement>('.cell')];
      cells[cells.indexOf(input) + 1]?.focus();
    }
  };

  const roundOk = isPlausibleRound(draft.round);
  return (
    <div class="editor" ref={root}>
      <div class="editor-row">
        <label class="field">
          <span>회차</span>
          <input
            inputMode="numeric"
            data-testid="round"
            value={draft.round ?? ''}
            aria-invalid={!roundOk}
            class={draft.roundUncertain ? 'doubt' : undefined}
            onInput={(e) => onChange({ ...draft, round: toNumber(e.currentTarget.value, 4), roundUncertain: false })}
          />
        </label>
        <label class="field">
          <span>구매금액</span>
          <input inputMode="numeric" data-testid="amount" value={draft.amount ?? ''} aria-invalid={draft.amount === null} onInput={(e) => onChange({ ...draft, amount: toNumber(e.currentTarget.value, 6) })} />
        </label>
      </div>
      <p class={roundOk && !draft.roundUncertain ? 'hint' : 'hint hint-warn'}>
        {roundOk ? `추첨일 ${drawDateText(draft.round!)}${draft.roundUncertain ? ', 회차를 용지와 비교하세요' : ''}` : '용지에 적힌 회차를 입력하세요'}
      </p>

      {draft.games.map((game, gi) => {
        const issues = numberIssues(game.numbers);
        const text = issueText(game);
        return (
          <fieldset class="game" key={gi}>
            <legend class="sr-only">{SLOTS[gi]} 게임</legend>
            <div class="game-head">
              <span class="slip-slot">{SLOTS[gi]}</span>
              <select aria-label={`${SLOTS[gi]} 게임 구분`} value={game.mode} onChange={(e) => setGame(gi, { ...game, mode: e.currentTarget.value as GameMode })}>
                {(Object.keys(MODE_LABEL) as GameMode[]).map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABEL[m]}
                  </option>
                ))}
              </select>
              {draft.games.length > 1 && (
                <button class="text-btn" onClick={() => resize(draft.games.filter((_, i) => i !== gi))} aria-label={`${SLOTS[gi]} 게임 삭제`}>
                  삭제
                </button>
              )}
            </div>
            <div class="cells">
              {game.numbers.map((n, ni) => (
                <input
                  key={ni}
                  class={`cell${game.uncertain[ni] ? ' doubt' : ''}`}
                  inputMode="numeric"
                  aria-label={`${SLOTS[gi]} 게임 ${ni + 1}번째 번호`}
                  aria-invalid={issues[ni] === 'range' || issues[ni] === 'duplicate'}
                  value={n ?? ''}
                  onFocus={(e) => e.currentTarget.select()}
                  onInput={(e) => onNumber(gi, ni, e.currentTarget)}
                />
              ))}
            </div>
            {text && <p class="hint hint-warn">{text}</p>}
          </fieldset>
        );
      })}
      {draft.games.length < MAX_GAMES && (
        <button class="btn btn-block" onClick={() => resize([...draft.games, emptyGame()])}>
          게임 추가
        </button>
      )}
      {draft.source === 'ocr' && draft.amount !== null && draft.round !== null && draft.amount !== defaultAmount(draft.round, draft.games.length) && <p class="hint hint-warn">게임 수와 구매금액이 맞지 않습니다. 빠진 게임이 있는지 확인하세요</p>}
    </div>
  );
}
