/** 짧은 안내(토스트)와 확인 창 */
import { useEffect, useRef, useState } from 'preact/hooks';

let show: (text: string) => void = () => {};
export const toast = (text: string) => show(text);

interface ConfirmOptions {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
  /** 실수를 막기 위해 직접 입력해야 하는 글자 */
  typeToConfirm?: string;
  /** 두 번째 선택지가 있을 때의 버튼 이름 */
  alternative?: string;
}
type Answer = 'yes' | 'alternative' | null;
let ask: (options: ConfirmOptions) => Promise<Answer> = async () => null;
/** 취소하면 null */
export const confirmDialog = (options: ConfirmOptions) => ask(options);

export function Feedback() {
  const [message, setMessage] = useState<string | null>(null);
  const [request, setRequest] = useState<(ConfirmOptions & { done: (answer: Answer) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef(0);

  show = (text) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = window.setTimeout(() => setMessage(null), 3200);
  };
  ask = (options) =>
    new Promise((resolve) => {
      setTyped('');
      setRequest({ ...options, done: resolve });
    });

  useEffect(() => {
    if (request) dialog.current?.showModal();
  }, [request]);

  const close = (answer: Answer) => {
    dialog.current?.close();
    request?.done(answer);
    setRequest(null);
  };

  return (
    <>
      <div class="toast" role="status" data-open={message ? '' : undefined}>
        {message}
      </div>
      {request && (
        <dialog
          ref={dialog}
          class="dialog"
          aria-labelledby="dialog-title"
          onCancel={(e) => {
            e.preventDefault();
            close(null);
          }}
        >
          <h2 id="dialog-title">{request.title}</h2>
          <p>{request.body}</p>
          {request.typeToConfirm && (
            <label class="field">
              <span>계속하려면 “{request.typeToConfirm}”를 입력하세요</span>
              <input value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
            </label>
          )}
          <div class="dialog-actions">
            <button class="btn" onClick={() => close(null)}>
              취소
            </button>
            {request.alternative && (
              <button class="btn" onClick={() => close('alternative')}>
                {request.alternative}
              </button>
            )}
            <button class={request.danger ? 'btn btn-danger' : 'btn btn-primary'} disabled={Boolean(request.typeToConfirm) && typed.trim() !== request.typeToConfirm} onClick={() => close('yes')}>
              {request.action}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
