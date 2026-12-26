import { useRef } from 'preact/hooks';
import { enqueueFiles } from '../state/scanQueue';
import { go } from '../state/route';

/** 숨긴 파일 입력을 여는 버튼. camera면 휴대폰 카메라 앱이 바로 열린다 */
export function PhotoButton({ camera, class: cls, children, testId }: { camera?: boolean; class: string; children: preact.ComponentChildren; testId: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button class={cls} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/*"
        multiple={!camera}
        capture={camera ? 'environment' : undefined}
        data-testid={testId}
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = '';
          if (!files.length) return;
          enqueueFiles(files);
          go('scan');
        }}
      />
    </>
  );
}
