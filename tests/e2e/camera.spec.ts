import { expect, test } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cards, image, open } from './helpers';

// 가상 용지 사진을 카메라 영상처럼 넣는다
const video = join(mkdtempSync(join(tmpdir(), 'camera-')), 'ticket.mjpeg');
const frame = readFileSync(image('camera-frame'));
writeFileSync(video, Buffer.concat([frame, frame]));

test.use({
  serviceWorkers: 'block',
  launchOptions: { ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chromium' }), args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`] },
});

test('카메라로 QR을 읽고 같은 용지는 한 번만 담는다', async ({ page }) => {
  await open(page, 'scan/camera');
  await expect(page.getByRole('status').first()).toContainText('1255회 5게임을 읽었습니다', { timeout: 30_000 });
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: '1장 확인하기' }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByTestId('round')).toHaveValue('1255');
});
