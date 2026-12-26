import type { Gray } from './types';
import type { WorkerReply } from './scan.worker';

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

function send<T>(payload: Record<string, unknown>): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ok) job?.resolve(data.value);
      else job?.reject(new Error(data.message));
    };
    worker.onerror = () => {
      for (const job of waiting.values()) job.reject(new Error('인식 모듈을 불러오지 못했습니다'));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ ...payload, id });
  });
}

export const decodeQrFast = (image: ImageData) => send<string[]>({ task: 'qr-fast', image });
export const decodeQr = (image: ImageData) => send<string[]>({ task: 'qr', image });
export const prepareImage = (image: ImageData) => send<Gray>({ task: 'prepare', image });
export const rotateImage = (gray: Gray, degrees: number) => send<ImageData>({ task: 'rotate', gray, degrees });
