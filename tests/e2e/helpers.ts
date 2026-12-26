import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
export const image = (name: string) => new URL(`fixtures/images/${name}.jpg`, root).pathname;
export const manifest: { name: string; round: number; amount: number; games: { mode: string; numbers: number[] }[] }[] = JSON.parse(readFileSync(new URL('fixtures/manifest.json', root), 'utf8'));
export const drawFile = JSON.parse(readFileSync(new URL('../public/data/draws.json', root), 'utf8'));

export const drawsUpTo = (round: number) => JSON.stringify({ ...drawFile, draws: drawFile.draws.slice(0, round) });

/** 시각과 당첨번호를 고정해 언제 실행해도 결과가 같게 한다 */
export async function open(page: Page, path = 'home', { time = '2026-12-20T12:00:00+09:00', rounds = 1255 } = {}) {
  await page.clock.setFixedTime(new Date(time));
  await page.route('**/data/draws.json', (r) => r.fulfill({ contentType: 'application/json', body: drawsUpTo(rounds) }));
  await page.goto(`./#/${path}`);
}

export async function upload(page: Page, names: string[]) {
  await page.getByTestId('photos').setInputFiles(names.map(image));
}

export const cards = (page: Page) => page.getByTestId('queue-card');

export async function cellValues(page: Page, index = 0): Promise<number[]> {
  return cards(page).nth(index).locator('.cell').evaluateAll((els) => els.map((e) => Number((e as HTMLInputElement).value)));
}

export async function addManually(page: Page, round: number, games: number[][]) {
  await page.goto('./#/scan/manual');
  await page.getByTestId('round').fill(String(round));
  for (let g = 1; g < games.length; g++) await page.getByRole('button', { name: '게임 추가' }).click();
  const cells = page.locator('.cell');
  for (const [i, n] of games.flat().entries()) await cells.nth(i).fill(String(n));
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page).toHaveURL(/#\/box/);
}
