import { Flashlight, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { contentKey } from '../core/lotto';
import { parseQr } from '../core/qr';
import { decodeQrFast } from '../scan/workerClient';
import { getSettings } from '../state/settings';
import { go } from '../state/route';
import { enqueueQr, getQueue } from '../state/scanQueue';

const FRAME_SIDE = 1440;

function cameraError(error: unknown): string {
  const name = (error as DOMException)?.name;
  if (name === 'NotAllowedError') return '카메라 권한이 꺼져 있습니다. 브라우저 설정에서 이 사이트의 카메라를 허용하세요';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '사용할 수 있는 카메라가 없습니다';
  if (name === 'NotReadableError') return '다른 앱이 카메라를 쓰고 있습니다. 그 앱을 닫고 다시 여세요';
  return '카메라를 열 수 없습니다';
}

/** 용지를 바꿔 가며 여러 장을 이어서 스캔한다 */
export function CameraScan() {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('용지의 QR을 화면 가운데에 맞추세요');
  const [count, setCount] = useState(0);
  const [torch, setTorch] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    const seen = new Set(getQueue().flatMap((q) => (q.draft?.serial ? [q.draft.serial] : [])));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    const loop = async () => {
      while (alive) {
        const v = video.current;
        if (v && v.readyState >= 2 && v.videoWidth) {
          const scale = Math.min(1, FRAME_SIDE / Math.max(v.videoWidth, v.videoHeight));
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const texts = await decodeQrFast(ctx.getImageData(0, 0, canvas.width, canvas.height)).catch(() => [] as string[]);
          if (!alive) return;
          for (const text of texts) {
            const parsed = parseQr(text);
            if (!parsed.ok) {
              setMessage(parsed.reason === 'broken' ? '번호가 올바르지 않은 QR입니다. 다시 비춰 보세요' : '로또 6/45 용지의 QR이 아닙니다');
              continue;
            }
            const id = parsed.ticket.serial ?? contentKey(parsed.ticket.round, parsed.ticket.games);
            if (seen.has(id)) continue;
            seen.add(id);
            const photo = getSettings().keepPhotos ? await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85)) : null;
            enqueueQr(parsed.ticket, photo);
            navigator.vibrate?.(60);
            setCount((n) => n + 1);
            setMessage(`${parsed.ticket.round}회 ${parsed.ticket.games.length}게임을 읽었습니다. 다음 용지를 비추세요`);
          }
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        track.current = stream.getVideoTracks()[0];
        if ((track.current.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorch(false);
        video.current!.srcObject = stream;
        await video.current!.play();
        void loop();
      } catch (e) {
        if (alive) setError(cameraError(e));
      }
    })();
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleTorch = async () => {
    await track.current?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).catch(() => {});
    setTorch(!torch);
  };

  return (
    <main class="camera">
      <h1 class="sr-only">QR 스캔</h1>
      <video ref={video} playsInline muted />
      {!error && <div class="finder" />}
      <div class="camera-top">
        <button class="icon-btn" aria-label="닫기" onClick={() => go('scan', true)}>
          <X size={22} strokeWidth={1.75} />
        </button>
        {torch !== null && (
          <button class="icon-btn" aria-label="손전등" aria-pressed={torch} onClick={() => void toggleTorch()}>
            <Flashlight size={20} strokeWidth={1.75} />
          </button>
        )}
      </div>
      <div class="camera-bottom">
        <p role="status">{error ?? message}</p>
        <button class="btn btn-primary btn-lg btn-block" onClick={() => go('scan', true)}>
          {count ? `${count}장 확인하기` : '다른 방법으로 등록'}
        </button>
      </div>
    </main>
  );
}
