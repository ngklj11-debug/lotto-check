import { expect, test as base } from '@playwright/test';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { cards, upload } from './helpers';

const DIST = new URL('../../dist/', import.meta.url).pathname;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml' };

/** 새 버전 배포와 서버 중단을 흉내 낼 수 있는 정적 서버 */
const test = base.extend<{ site: { url: string; release: () => void; down: (v: boolean) => void } }>({
  site: async ({}, use) => {
    let suffix = '';
    let down = false;
    const server = createServer((req, res) => {
      if (down) return void req.socket.destroy();
      const path = new URL(req.url!, 'http://x').pathname.replace(/^\/lotto-check\//, '') || 'index.html';
      const file = join(DIST, path);
      if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      if (path === 'sw.js') return void res.end(readFileSync(file, 'utf8') + suffix);
      createReadStream(file).pipe(res);
    });
    await new Promise<void>((r) => server.listen(0, r));
    await use({ url: `http://localhost:${(server.address() as AddressInfo).port}/lotto-check/`, release: () => (suffix = '\n// 새 버전'), down: (v) => (down = v) });
    server.closeAllConnections();
    server.close();
  },
});
test.use({ baseURL: undefined });

const ready = (page: import('@playwright/test').Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready));

test('설치 조건: 매니페스트와 아이콘', async ({ page, site }) => {
  await page.goto(site.url);
  const cdp = await page.context().newCDPSession(page);
  const { errors, url } = (await cdp.send('Page.getAppManifest')) as { errors: unknown[]; url: string };
  expect(errors).toEqual([]);
  const manifest = await (await page.request.get(url)).json();
  expect(manifest).toMatchObject({ name: '로또 확인', display: 'standalone', start_url: '/lotto-check/', scope: '/lotto-check/' });
  for (const icon of manifest.icons) expect((await page.request.get(new URL(icon.src, url).href)).status()).toBe(200);
  await ready(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
});

test('인터넷이 끊겨도 기록을 보고 QR 사진을 읽는다', async ({ page, site }) => {
  await page.goto(site.url);
  await ready(page);
  await expect(page.locator('.hero .balls')).toBeVisible();
  await page.goto(`${site.url}#/scan/manual`);
  await page.getByTestId('round').fill('1255');
  for (const [i, n] of [4, 14, 16, 23, 31, 45].entries()) await page.locator('.cell').nth(i).fill(String(n));
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByTestId('slip')).toContainText('1등');

  site.down(true);
  await page.reload();
  await expect(page.getByTestId('slip')).toContainText('1등');
  await page.goto(`${site.url}#/home`);
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  await page.goto(`${site.url}#/stats`);
  await expect(page.locator('.chart canvas')).toBeVisible();
  await page.goto(`${site.url}#/scan`);
  await upload(page, ['qr-second']);
  await expect(cards(page)).toContainText('QR로 인식', { timeout: 30_000 });
});

test('미리 받아두면 글자 인식도 인터넷 없이 된다', async ({ page, site }) => {
  await page.goto(site.url);
  await ready(page);
  await page.reload();
  await page.goto(`${site.url}#/settings`);
  await page.getByRole('button', { name: '받기' }).click();
  await expect(page.locator('.toast')).toHaveText('글자 인식 파일을 받았습니다', { timeout: 30_000 });
  site.down(true);
  await page.reload();
  await page.goto(`${site.url}#/scan`);
  await upload(page, ['ocr-second']);
  await expect(cards(page)).toContainText('글자로 인식', { timeout: 40_000 });
});

test('새 버전을 알리고, 업데이트해도 기록이 남는다', async ({ page, site }) => {
  await page.goto(site.url);
  await ready(page);
  await page.reload();
  await page.goto(`${site.url}#/scan/manual`);
  for (const [i, n] of [1, 2, 3, 4, 5, 6].entries()) await page.locator('.cell').nth(i).fill(String(n));
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByTestId('slip')).toHaveCount(1);

  site.release();
  await page.goto(`${site.url}#/settings`);
  await page.getByRole('button', { name: '업데이트 확인' }).click();
  await expect(page.getByText('새 버전이 있습니다')).toBeVisible();
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: '업데이트' }).first().click()]);
  await expect(page.getByText('새 버전이 있습니다')).toHaveCount(0);
  await page.goto(`${site.url}#/box`);
  await expect(page.getByTestId('slip')).toHaveCount(1);
});

test('백그라운드 동기화 신호가 오면 결과 알림을 띄운다', async ({ page, site, context }) => {
  await context.grantPermissions(['notifications'], { origin: new URL(site.url).origin });
  await page.goto(site.url);
  await ready(page);
  const last = JSON.parse(readFileSync(join(DIST, 'data/draws.json'), 'utf8')).draws.length;
  await page.goto(`${site.url}#/scan/manual`);
  await page.getByTestId('round').fill(String(last));
  for (const [i, n] of [1, 2, 3, 4, 5, 6].entries()) await page.locator('.cell').nth(i).fill(String(n));
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByTestId('slip')).toHaveCount(1);

  const cdp = await context.newCDPSession(page);
  const registrationId = await new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId));
    void cdp.send('ServiceWorker.enable');
  });
  await cdp.send('ServiceWorker.dispatchPeriodicSyncEvent', { origin: new URL(site.url).origin, registrationId, tag: 'check-draw' });
  await expect.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title))).toEqual([`${last}회 추첨 결과`]);
});
