import { organizerPost } from './organizer';
import { test, request } from '@playwright/test';

test('screenshot lobby dialog with 2 slots (minimum)', async ({ page }) => {
  // Reset and start demo - 2 slots by default
  const context = await request.newContext();
  await context.post('http://localhost:3001/test/reset');
  await organizerPost('/game/demo/start');
  await context.dispose();

  await page.goto('http://localhost:3001');
  await page.waitForSelector('#new-game-btn', { timeout: 10000 });
  await page.click('#new-game-btn');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'lobby-2slots.png', fullPage: false });
});

test('screenshot lobby dialog with 4 slots', async ({ page }) => {
  // Reset and start demo
  const context = await request.newContext();
  await context.post('http://localhost:3001/test/reset');
  await organizerPost('/game/demo/start');
  // Add 2 more slots (to have 4 total)
  await context.post('http://localhost:3001/lobby/slot/add');
  await context.post('http://localhost:3001/lobby/slot/add');
  await context.dispose();

  await page.goto('http://localhost:3001');
  await page.waitForSelector('#new-game-btn', { timeout: 10000 });
  await page.click('#new-game-btn');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'lobby-4slots.png', fullPage: false });
});
