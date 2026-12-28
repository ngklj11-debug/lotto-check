// 앱에 포함되는 패키지의 라이선스 전문을 모아 THIRD_PARTY_NOTICES.md 를 만든다: node scripts/notices.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises';

const bundled = ['preact', 'dexie', 'chart.js', '@kurkle/color', 'lucide-preact', 'zxing-wasm', 'tesseract.js', 'tesseract.js-core', '@tesseract.js-data/kor', '@fontsource/ibm-plex-mono', 'workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies', 'workbox-cacheable-response'];
const extra = [
  'ZXing-C++ (zxing-wasm에 포함), Apache-2.0, https://github.com/zxing-cpp/zxing-cpp',
  'Tesseract OCR 및 tessdata (tesseract.js-core와 언어 데이터에 포함), Apache-2.0, https://github.com/tesseract-ocr/tesseract',
  'IBM Plex Mono, SIL Open Font License 1.1, https://github.com/IBM/plex',
  'Nanum Gothic, Nanum Gothic Coding (시험용 이미지에만 사용), SIL Open Font License 1.1',
  '숫자 판별기(src/scan/digitModel.ts)는 이 저장소에서 직접 학습했다. 학습 그림에는 Fontsource의 공개 글꼴을 썼고 글꼴 자체는 포함하지 않는다',
];
let list = '';
let texts = '';
for (const name of bundled) {
  const dir = new URL(`../node_modules/${name}/`, import.meta.url);
  const pkg = JSON.parse(await readFile(new URL('package.json', dir), 'utf8'));
  list += `| ${name} | ${pkg.version} | ${pkg.license} |\n`;
  const file = (await readdir(dir)).find((f) => /^licen[sc]e/i.test(f));
  if (file) texts += `\n## ${name}\n\n\`\`\`text\n${(await readFile(new URL(file, dir), 'utf8')).trim()}\n\`\`\`\n`;
}
await writeFile(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), `# 오픈소스 라이선스 안내\n\n이 앱에 포함된 오픈소스입니다. 개발과 시험에만 쓰는 패키지는 package.json을 참고하세요.\n\n| 패키지 | 버전 | 라이선스 |\n| --- | --- | --- |\n${list}\n${extra.map((e) => `- ${e}`).join('\n')}\n${texts}`);
