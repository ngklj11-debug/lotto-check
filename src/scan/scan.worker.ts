import { prepareZXingModule } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { rotate, toRgba } from './imaging';
import { prepareForOcr } from './prepare';
import { decodeFast, decodeThorough } from './qrDecode';
import type { Gray } from './types';

prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL(wasmUrl, self.location.href).href : prefix + path) } });

export type WorkerRequest = { id: number; image: ImageData; task: 'qr-fast' | 'qr' | 'prepare' } | { id: number; task: 'rotate'; gray: Gray; degrees: number };
export type WorkerReply = { id: number; ok: true; value: unknown } | { id: number; ok: false; message: string };

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const reply = (message: WorkerReply) => (self as unknown as Worker).postMessage(message);
  try {
    let value: unknown;
    if (data.task === 'qr-fast') value = await decodeFast(data.image);
    else if (data.task === 'qr') value = await decodeThorough(data.image);
    else if (data.task === 'prepare') value = prepareForOcr(data.image);
    else if (data.task === 'rotate') value = toRgba(rotate(data.gray, data.degrees));
    reply({ id: data.id, ok: true, value });
  } catch (error) {
    reply({ id: data.id, ok: false, message: String(error) });
  }
};
