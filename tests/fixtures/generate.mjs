// 가상 용지 사진을 만든다: node tests/fixtures/generate.mjs
// 이름을 붙이면 그 그림만 다시 만든다: node tests/fixtures/generate.mjs web-purchase
// 결과는 images/*.jpg 와 manifest.json. 실제 복권 사진은 사용하지 않는다.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import QRCode from 'qrcode';

const here = new URL('./', import.meta.url);
const fontDir = new URL('../../node_modules/@fontsource/nanum-gothic-coding/', here);
const LETTER = { 자동: 'q', 수동: 'm', 반자동: 's' };
const MODE = { 자동: 'auto', 수동: 'manual', 반자동: 'semi' };

const A = [
  { label: '자동', numbers: [4, 14, 16, 23, 31, 45] },
  { label: '자동', numbers: [3, 8, 17, 26, 35, 41] },
  { label: '수동', numbers: [1, 7, 12, 23, 31, 45] },
  { label: '반자동', numbers: [4, 14, 16, 23, 31, 27] .sort((a, b) => a - b) },
  { label: '자동', numbers: [2, 11, 19, 28, 36, 44] },
];
const B = [
  { label: '수동', numbers: [5, 10, 20, 29, 33, 39] },
  { label: '자동', numbers: [24, 33, 36, 39, 40, 42] },
];
const qrText = (round, games, serial) => {
  const slots = games.map((g) => LETTER[g.label] + g.numbers.map((n) => String(n).padStart(2, '0')).join(''));
  while (slots.length < 5) slots.push('n000000000000');
  return `http://m.dhlottery.co.kr/?v=${String(round).padStart(4, '0')}${slots.join('')}${serial}`;
};
const t = (round, games, serial, dates) => ({ round, games, serial, dates });
const T1 = t(1255, A, '0123456789', { issued: '2026/12/18 (금) 18:22:31', draw: '2026/12/19 (토)', deadline: '2027/12/20' });
const T2 = t(1254, B, '9876543210', { issued: '2026/12/09 (수) 12:05:10', draw: '2026/12/12 (토)', deadline: '2027/12/13' });

// 인터넷 구매내역 화면. 앞 칸의 11을 놓치면 뒤 번호가 밀리는지 확인한다
const WEB = [
  { label: '자동', numbers: [2, 18, 24, 33, 38, 41] },
  { label: '자동', numbers: [6, 9, 11, 17, 21, 40] },
  { label: '반자동', numbers: [11, 12, 22, 34, 37, 44] },
  { label: '자동', numbers: [1, 11, 14, 19, 31, 42] },
  { label: '수동', numbers: [11, 26, 27, 30, 35, 43] },
];
const T3 = t(1255, WEB, '', { issued: '2026/12/18', draw: '2026/12/19', deadline: '2027/12/20' });
const only = process.argv[2];

const cases = [
  ['qr-normal', T1, {}, {}],
  ['qr-second', T2, {}, {}],
  ['qr-rotated', T1, {}, { rotate: 137 }],
  ['qr-tilted', T2, {}, { rotate: -18, tilt: 24 }],
  ['qr-blurry', T1, {}, { blur: 2.2, noise: 10 }],
  ['qr-dark', T2, {}, { dim: 0.35, shadow: true }],
  ['qr-damaged', T1, { damage: 0.16 }, { rotate: 6 }],
  ['ocr-normal', T1, { damage: 1 }, {}],
  ['ocr-second', T2, { damage: 1 }, {}],
  ['ocr-tilted', T1, { damage: 1 }, { rotate: 11, tilt: 16 }],
  ['ocr-upside-down', T2, { damage: 1 }, { rotate: 180 }],
  ['ocr-sideways', T1, { damage: 1 }, { rotate: 90 }],
  ['ocr-shadow', T1, { damage: 1 }, { dim: 0.6, shadow: true, rotate: -5 }],
  ['ocr-qr-broken', T2, { damage: 0.55 }, { rotate: 3 }],
  // 카메라 영상 시험에만 쓴다
  ['camera-frame', T1, {}, { landscape: true, scale: 0.9, rotate: 4 }],
  ['ocr-no-edge', T1, { damage: 1 }, { rotate: 7, plain: true }],
  ['web-purchase', T3, { web: true }, {}],
  ['web-purchase-small', T3, { web: true, width: 412 }, {}],
];

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const page = await browser.newPage();
const names = (await readdir(new URL('files/', fontDir))).filter((f) => /-(400|700)-normal.*woff2$/.test(f));
const css = [];
for (const file of ['korean-400.css', 'korean-700.css', 'latin-400.css', 'latin-700.css', '400.css', '700.css']) css.push(await readFile(new URL(file, fontDir), 'utf8').catch(() => ''));
let sheet = css.join('\n');
for (const name of names) if (sheet.includes(name)) sheet = sheet.replaceAll(`./files/${name}`, `data:font/woff2;base64,${(await readFile(new URL(`files/${name}`, fontDir))).toString('base64')}`);
for (const [weight, set] of [[400, 'latin'], [700, 'latin']]) {
  const file = new URL(`../../node_modules/@fontsource/nanum-gothic/files/nanum-gothic-${set}-${weight}-normal.woff2`, here);
  sheet += `@font-face{font-family:"Web";font-weight:${weight};src:url(data:font/woff2;base64,${(await readFile(file)).toString('base64')})}`;
}
await page.setContent(`<style>${sheet} body{margin:0}</style><p style="font-family:'Nanum Gothic Coding'">시험용 제 회 발행일 추첨일 지급기한 토금수 금액 자동 수동 반자동 ₩ 0123456789</p>`);
await page.addScriptTag({ content: await readFile(new URL('draw.js', here), 'utf8') });
await page.evaluate(async () => {
  await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 30px Web`)));
  await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 30px "Nanum Gothic Coding"`, '시험용제회발행일추첨지급기한토금수액자동반₩0123456789ABCDE')));
  await document.fonts.ready;
});

const manifest = [];
for (const [name, ticket, paper, shot] of cases) {
  if (name !== 'camera-frame') manifest.push({ name, round: ticket.round, amount: ticket.games.length * 1000, games: ticket.games.map((g) => ({ mode: MODE[g.label], numbers: g.numbers })) });
  if (only && only !== name) continue;
  if (paper.web) {
    const size = await page.evaluate((p) => window.drawPurchase(p), { ...ticket, width: paper.width ?? 1080 });
    await page.setViewportSize(size);
    await page.screenshot({ path: new URL(`images/${name}.jpg`, here).pathname, type: 'jpeg', quality: 80 });
    continue;
  }
  const code = QRCode.create(qrText(ticket.round, ticket.games, ticket.serial), { errorCorrectionLevel: 'M' }).modules;
  const qr = Array.from({ length: code.size }, (_, y) => Array.from({ length: code.size }, (_, x) => Boolean(code.get(y, x))));
  const size = await page.evaluate(([p, s]) => window.shoot(window.drawTicket(p), s), [{ ...ticket, ...paper, qr }, shot]);
  await page.setViewportSize(size);
  await page.screenshot({ path: new URL(`images/${name}.jpg`, here).pathname, type: 'jpeg', quality: 70 });
}
// 복권이 아닌 QR
const other = QRCode.create('https://example.com/open-me', {}).modules;
await page.setViewportSize({ width: 600, height: 600 });
await page.evaluate((m) => {
  const c = document.createElement('canvas');
  c.width = c.height = 600;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 600, 600);
  g.fillStyle = '#000';
  const s = 400 / m.length;
  m.forEach((r, y) => r.forEach((on, x) => on && g.fillRect(100 + x * s, 100 + y * s, s + 0.4, s + 0.4)));
  document.body.replaceChildren(c);
}, Array.from({ length: other.size }, (_, y) => Array.from({ length: other.size }, (_, x) => Boolean(other.get(y, x)))));
if (!only) await page.screenshot({ path: new URL('images/not-lotto.jpg', here).pathname, type: 'jpeg', quality: 80 });
await writeFile(new URL('manifest.json', here), JSON.stringify(manifest, null, 1) + '\n');
await browser.close();
