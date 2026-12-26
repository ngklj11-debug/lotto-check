import { expect, test } from '@playwright/test';
import { addManually, cards, open, upload } from './helpers';

test.use({ serviceWorkers: 'block' });

const ROUTES = ['home', 'scan', 'scan/manual', 'box', 'stats', 'settings', 'draws/1255', 'pick'];

for (const [width, height] of [[320, 568], [360, 740], [412, 915], [844, 390], [768, 1024], [1280, 800]]) {
  test(`화면 잘림 없음: ${width}x${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await open(page);
    await addManually(page, 1255, [[4, 14, 16, 23, 31, 45], [4, 14, 16, 23, 27, 31], [1, 2, 3, 5, 6, 7]]);
    await addManually(page, 1256, [[10, 20, 30, 40, 41, 42]]);
    await page.goto('./#/scan');
    await upload(page, ['qr-second']);
    await expect(cards(page)).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    await page.goto('./#/pick');
    await page.getByText('포함·제외할 번호').click();
    await page.getByRole('button', { name: '번호 만들기' }).click();
    await page.getByRole('button', { name: '이 번호 저장' }).click();
    for (const route of ROUTES) {
      await page.goto(`./#/${route}`);
      await page.waitForTimeout(route === 'stats' ? 500 : 100);
      if (route === 'pick') await page.getByText('홀짝·합계 조건').click();
      const problems = await page.evaluate(() => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push(`가로 넘침 ${document.documentElement.scrollWidth}`);
        for (const el of document.querySelectorAll<HTMLElement>('main *, nav *')) {
          const r = el.getBoundingClientRect();
          if (!r.width || el.closest('.sr-only, svg')) continue;
          if (r.right > innerWidth + 1 || r.left < -1) out.push(`밖으로 나감 ${el.className || el.tagName}`);
          if (el.matches('button, a.btn, .chip, .state, .figure strong') && el.scrollWidth > el.clientWidth + 1) out.push(`글자 잘림 ${el.textContent}`);
        }
        return out;
      });
      expect(problems, route).toEqual([]);
      // 본문 끝이 하단 메뉴에 가려지지 않아야 한다
      const hidden = await page.evaluate(() => {
        scrollTo(0, document.body.scrollHeight);
        const last = document.querySelector('main')!.lastElementChild!.getBoundingClientRect();
        const tabs = document.querySelector('.tabs')!.getBoundingClientRect();
        return tabs.width === innerWidth && last.bottom > tabs.top + 1;
      });
      expect(hidden, `${route} 하단 가림`).toBe(false);
      if (process.env.SHOTS) {
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `${process.env.SHOTS}/${info.title.match(/\d+x/)![0]}${route.replace('/', '-')}.png`, fullPage: width < 1000 });
      }
    }
    expect(errors).toEqual([]);
  });
}
