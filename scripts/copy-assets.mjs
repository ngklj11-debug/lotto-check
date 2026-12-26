// Tesseract.js 실행 파일과 한국어 데이터를 public/ocr 로 복사한다. (외부 CDN을 쓰지 않기 위함)
import { cp, mkdir } from 'node:fs/promises';

const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz', 'kor.traineddata.gz'],
];
await mkdir('public/ocr', { recursive: true });
await Promise.all(files.map(([from, to]) => cp(`node_modules/${from}`, `public/ocr/${to}`)));
