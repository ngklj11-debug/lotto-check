import { expect, test } from '@playwright/test';
import { cards, cellValues, image, manifest, open, upload } from './helpers';

test.use({ serviceWorkers: 'block' });

for (const expected of manifest) {
  test(`사진 인식: ${expected.name}`, async ({ page }) => {
    await open(page, 'scan');
    await upload(page, [expected.name]);
    await expect(cards(page)).toHaveAttribute('data-status', 'ready', { timeout: 50_000 });
    await expect(cards(page)).toContainText(expected.name.startsWith('qr') ? 'QR로 인식' : '글자로 인식');
    await expect(page.getByTestId('round')).toHaveValue(String(expected.round));
    await expect(page.getByTestId('amount')).toHaveValue(String(expected.amount));
    expect(await cellValues(page)).toEqual(expected.games.flatMap((g) => g.numbers));
    if (expected.name.startsWith('web')) await expect(page.locator('.cell.doubt')).toHaveCount(0);
    const modes = await page.locator('.game select').evaluateAll((els) => els.map((e) => (e as HTMLSelectElement).value));
    expect(modes).toEqual(expected.games.map((g) => g.mode));
  });
}

test('여러 장을 한 번에 올리고 확인된 복권을 모두 저장한다', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await open(page, 'scan');
  await upload(page, ['qr-normal', 'qr-second', 'qr-rotated', 'not-lotto']);
  await expect(cards(page).nth(3)).toHaveAttribute('data-status', 'failed', { timeout: 50_000 });
  await expect(cards(page).nth(3)).toContainText('로또 6/45 용지의 QR이 아닙니다');
  await expect(cards(page).nth(2)).toContainText('이미 등록한 용지입니다');
  await page.getByRole('button', { name: '확인된 2장 모두 저장' }).click();
  await expect(cards(page)).toHaveCount(2);
  await page.goto('./#/box');
  await expect(page.getByTestId('slip')).toHaveCount(2);
  await expect(page.getByTestId('slip').first()).toContainText('1등 21억 382만원');
  await expect(page.getByTestId('slip').nth(1)).toContainText('4등 50,000원');
  await page.goto('./#/home');
  await expect(page.getByTestId('spent')).toHaveText('7,000원');
  await expect(page.getByTestId('won')).toHaveText('21억 387만원');
  expect(outside).toEqual([]);
});

test('저장한 용지를 다시 올리면 막는다', async ({ page }) => {
  await open(page, 'scan');
  await upload(page, ['qr-second']);
  await cards(page).getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('slip')).toHaveCount(1);
  await page.goto('./#/scan');
  await upload(page, ['qr-tilted']);
  await expect(cards(page)).toContainText('이미 등록한 용지입니다');
  await expect(cards(page).getByRole('button', { name: '저장' })).toBeDisabled();
});

test('사진이 아닌 파일은 이유를 알려 준다', async ({ page }) => {
  await open(page, 'scan');
  await page.getByTestId('photos').setInputFiles({ name: '깨진사진.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') });
  await expect(cards(page)).toContainText('사진으로 열 수 없습니다');
});

test('글자 인식 파일을 받지 못하면 다시 시도할 수 있다', async ({ page }) => {
  await open(page, 'scan');
  await page.route('**/ocr/**', (r) => r.abort());
  await upload(page, ['ocr-second']);
  await expect(cards(page)).toContainText('글자 인식 파일도 받지 못했습니다', { timeout: 50_000 });
  await page.unroute('**/ocr/**');
  await cards(page).getByRole('button', { name: '다시 시도' }).click();
  await expect(cards(page)).toHaveAttribute('data-status', 'ready', { timeout: 50_000 });
});

test('원본 사진을 보관하고 삭제한다', async ({ page }) => {
  await open(page, 'scan');
  await upload(page, ['qr-second']);
  await cards(page).getByRole('button', { name: '저장' }).click();
  await page.getByTestId('slip').click();
  await expect(page.locator('img.photo')).toBeVisible();
  await page.getByRole('button', { name: '사진 삭제' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '사진 삭제' }).click();
  await expect(page.locator('img.photo')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1254회 복권' })).toBeVisible();
});

test('홈에서 바로 사진을 등록한다', async ({ page }) => {
  await open(page);
  await page.getByTestId('home-photos').setInputFiles(image('qr-normal'));
  await expect(page).toHaveURL(/#\/scan/);
  await expect(cards(page)).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
});
