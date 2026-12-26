import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addManually, drawsUpTo, open } from './helpers';

test.use({ serviceWorkers: 'block' });

const WIN = [4, 14, 16, 23, 31, 45];
const LOSE = [1, 2, 3, 5, 6, 7];

test('직접 입력에서 누락, 범위 초과, 중복 번호를 막는다', async ({ page }) => {
  await open(page, 'scan/manual');
  const save = page.getByRole('button', { name: '저장', exact: true });
  const cells = page.locator('.cell');
  await expect(page.getByText('번호 6개가 비어 있습니다')).toBeVisible();
  await expect(save).toBeDisabled();
  for (const [i, n] of [1, 2, 3, 4, 5, 46].entries()) await cells.nth(i).fill(String(n));
  await expect(page.getByText('1에서 45 사이여야')).toBeVisible();
  await cells.nth(5).fill('5');
  await expect(page.getByText('같은 번호가 두 번')).toBeVisible();
  await expect(save).toBeDisabled();
  await cells.nth(5).fill('6');
  await expect(save).toBeEnabled();
  await page.getByTestId('round').fill('9999');
  await expect(save).toBeDisabled();
});

test('추첨 전에는 대기, 추첨 뒤에는 자동으로 결과가 바뀐다', async ({ page }) => {
  await open(page, 'home', { time: '2026-12-19T20:30:00+09:00', rounds: 1254 });
  await addManually(page, 1255, [WIN, LOSE]);
  await expect(page.getByTestId('slip')).toContainText('추첨 전');
  await page.goto('./#/home');
  await expect(page.getByTestId('waiting')).toHaveText('1건');

  // 추첨은 끝났지만 번호가 아직 없다
  await page.clock.setFixedTime(new Date('2026-12-19T20:40:00+09:00'));
  await page.reload();
  await expect(page.getByText('1255회 결과를 기다리는 중입니다')).toBeVisible();
  await page.goto('./#/box');
  await expect(page.getByTestId('slip')).toContainText('결과 확인 중');

  // 앱으로 돌아오면 새 번호를 받아 판정한다
  await page.unroute('**/data/draws.json');
  await page.route('**/data/draws.json', (r) => r.fulfill({ contentType: 'application/json', body: drawsUpTo(1255) }));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('slip')).toContainText('1등 20억 3,866만원');
  await expect(page.locator('.num.hit')).toHaveCount(6);
});

test('당첨번호를 받지 못하면 알리고, 다시 시도하거나 직접 입력할 수 있다', async ({ page }) => {
  await open(page, 'home', { rounds: 1254 });
  await expect(page.getByRole('heading', { name: '1254회 당첨번호' })).toBeVisible();
  await page.unroute('**/data/draws.json');
  await page.route('**/data/draws.json', (r) => r.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('1254회까지 저장된 번호로 표시합니다', { timeout: 15_000 });

  await addManually(page, 1255, [WIN]);
  await page.goto('./#/draws/1255');
  const cells = page.locator('.cell');
  for (const [i, n] of [...WIN, 27].entries()) await cells.nth(i).fill(String(n));
  await page.getByRole('button', { name: '직접 입력한 번호 저장' }).click();
  await expect(page.getByText('직접 입력한 번호입니다')).toBeVisible();
  await expect(page.getByTestId('slip')).toContainText('1등, 당첨금 집계 중');

  // 공식 번호가 오면 직접 입력한 값보다 우선한다
  await page.unroute('**/data/draws.json');
  await page.route('**/data/draws.json', (r) => r.fulfill({ contentType: 'application/json', body: drawsUpTo(1255) }));
  await page.goto('./#/home');
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByTestId('won')).toHaveText('20억 3,866만원');
});

test('보관함에서 거르고, 찾고, 정렬하고, 고치고, 지운다', async ({ page }) => {
  await open(page);
  await addManually(page, 1255, [WIN]);
  await addManually(page, 1254, [LOSE]);
  await addManually(page, 1256, [[8, 9, 10, 11, 12, 13]]);
  const slips = page.getByTestId('slip');
  await expect(slips).toHaveCount(3);
  await expect(slips.first()).toContainText('1256회');
  for (const [name, round] of [['대기', '1256회'], ['당첨', '1255회'], ['낙첨', '1254회'], ['미수령', '1255회']]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(slips).toHaveCount(1);
    await expect(slips).toContainText(round);
  }
  await page.getByRole('button', { name: '전체' }).click();
  await page.getByRole('searchbox').fill('9 13');
  await expect(slips).toHaveCount(1);
  await page.getByRole('searchbox').fill('1254');
  await expect(slips).toContainText('1254회');
  await page.getByRole('searchbox').fill('');
  await page.getByLabel('정렬').selectOption('prize');
  await expect(slips.first()).toContainText('1255회');

  // 수령 처리
  await slips.first().click();
  await page.getByRole('switch', { name: '당첨금 수령 완료' }).check();
  await expect(page.locator('.slip-foot')).toHaveText('수령 완료');

  // 수정하면 판정도 바뀐다
  await page.getByRole('button', { name: '수정' }).click();
  await page.locator('.cell').nth(5).fill('44');
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.locator('.slip')).toContainText('3등');

  await page.getByRole('button', { name: '삭제' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '취소' }).click();
  await page.getByRole('button', { name: '삭제' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '삭제' }).click();
  await expect(slips).toHaveCount(2);
});

test('백업, 초기화, 복원 뒤에도 기록이 같다', async ({ page }) => {
  await open(page);
  await addManually(page, 1255, [WIN, LOSE]);
  await page.goto('./#/home');
  const won = await page.getByTestId('won').textContent();
  await page.goto('./#/settings');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '백업', exact: true }).click()]);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '내보내기' }).click()]);
  expect(readFileSync(await csv.path(), 'utf8')).toContain('1255,2026-12-19,A,수동,4,14,16,23,31,45,당첨,1등');

  await page.getByRole('button', { name: '초기화' }).click();
  const erase = page.getByRole('dialog').getByRole('button', { name: '모두 지우기' });
  await expect(erase).toBeDisabled();
  await page.getByRole('dialog').getByRole('textbox').fill('초기화');
  await erase.click();
  await page.goto('./#/box');
  await expect(page.getByText('등록한 복권이 없습니다')).toBeVisible();

  await page.goto('./#/settings');
  await page.getByTestId('restore').setInputFiles(await backup.path());
  await expect(page.locator('.toast')).toHaveText('1장을 복원했습니다');
  await page.goto('./#/home');
  await expect(page.getByTestId('won')).toHaveText(won!);

  await page.goto('./#/settings');
  await page.getByTestId('restore').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.locator('.toast')).toHaveText('이 앱에서 만든 백업 파일이 아닙니다');
});

test('통계 금액과 기간 전환', async ({ page }) => {
  await open(page);
  await addManually(page, 1254, [LOSE]);
  await addManually(page, 1255, [[4, 14, 16, 1, 2, 3], LOSE]);
  await page.goto('./#/stats');
  await expect(page.getByTestId('net')).toHaveText('+2,000원');
  await expect(page.locator('.figures')).toContainText('+66.7%');
  // 막대가 실제로 그려졌는지 색이 있는 픽셀로 확인한다
  await expect
    .poll(() =>
      page.locator('.chart canvas').evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let red = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 3] > 200) red++;
        return red;
      }),
    )
    .toBeGreaterThan(200);
  await page.getByText('표로 보기').click();
  await expect(page.locator('.table tbody tr')).toHaveCount(2);
  await page.getByRole('radio', { name: '월간' }).click();
  await expect(page.locator('.table tbody tr')).toHaveCount(1);
  await page.getByRole('radio', { name: '전체 회차' }).click();
  await expect(page.getByText('당첨 확률은 같습니다')).toBeVisible();
});

test('과거 회차를 조회한다', async ({ page }) => {
  await open(page, 'draws');
  await page.getByLabel('조회할 회차').fill('1');
  await page.getByRole('button', { name: '조회' }).click();
  await expect(page.locator('.stepper-now')).toContainText('2002.12.07');
  await expect(page.getByRole('img', { name: '당첨번호 10, 23, 29, 33, 37, 40, 보너스 16' })).toBeVisible();
  await expect(page.locator('.table tbody tr').first()).toContainText('당첨 없음');
});

test('테마 선택이 다시 열어도 유지된다', async ({ page }) => {
  await open(page, 'settings');
  await page.getByRole('radio', { name: '다크' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(20, 20, 21)');
});
