import { organizerPost } from './organizer';
import { test, expect, request } from '@playwright/test';

const SERVER_URL = 'http://localhost:3001';

async function resetServer() {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/test/reset`);
  await context.dispose();
}

async function startDemo() {
  const context = await request.newContext();
  await organizerPost('/game/demo/start');
  await context.dispose();
}

async function registerBot(name: string): Promise<{ botId: string; apiKey: string }> {
  const context = await request.newContext();
  const response = await context.post(`${SERVER_URL}/bot/register`, {
    data: { name },
  });
  const data = await response.json();
  await context.dispose();
  return { botId: data.botId, apiKey: data.apiKey };
}

async function sendHeartbeat(apiKey: string) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/bot/heartbeat`, {
    headers: { 'x-api-key': apiKey },
  });
  await context.dispose();
}

async function assignBotToSlot(slotIndex: number, botId: string) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/lobby/assign`, {
    data: { slotIndex, botId },
  });
  await context.dispose();
}

// ============================================
// VISUAL REGRESSION TESTS
// ============================================
test.describe('Visual Regression', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('main game view - demo mode', async ({ page }) => {
    await startDemo();
    await page.goto('/');
    await page.waitForTimeout(2000); // Let demo settle

    // Hide dynamic elements that change every frame
    await page.evaluate(() => {
      // Hide time display (changes constantly)
      const time = document.getElementById('time-remaining');
      if (time) time.style.visibility = 'hidden';
    });

    await expect(page).toHaveScreenshot('demo-mode.png', {
      maxDiffPixels: 500, // Allow small differences (tank positions vary)
    });
  });

  test('lobby modal - empty', async ({ page }) => {
    await startDemo();
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');
    await page.waitForTimeout(500);

    await expect(page.locator('#lobby-modal')).toHaveScreenshot('lobby-empty.png');
  });

  test('lobby modal - with bots', async ({ page }) => {
    await startDemo();

    // Register bots
    const bot1 = await registerBot('AlphaBot');
    const bot2 = await registerBot('BetaBot');
    const bot3 = await registerBot('GammaBot');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);
    await sendHeartbeat(bot3.apiKey);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');
    await page.waitForTimeout(500);

    await expect(page.locator('#lobby-modal')).toHaveScreenshot('lobby-with-bots.png');
  });

  test('lobby modal - bots assigned', async ({ page }) => {
    await startDemo();

    // Register and assign bots
    const bot1 = await registerBot('Player1');
    const bot2 = await registerBot('Player2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');
    await page.waitForTimeout(500);

    await expect(page.locator('#lobby-modal')).toHaveScreenshot('lobby-assigned.png');
  });

  test('info bar layout', async ({ page }) => {
    await startDemo();
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Snapshot just the info bar
    await expect(page.locator('.info-bar')).toHaveScreenshot('info-bar.png', {
      maxDiffPixels: 100,
    });
  });

  test('legend bar layout', async ({ page }) => {
    await startDemo();
    await page.goto('/');
    await page.waitForTimeout(500);

    await expect(page.locator('.legend-bar')).toHaveScreenshot('legend-bar.png');
  });

  test('scoreboard - 2 players', async ({ page }) => {
    await startDemo();
    await page.goto('/');
    await page.waitForTimeout(1000);

    await expect(page.locator('#score-board')).toHaveScreenshot('scoreboard-2p.png', {
      maxDiffPixels: 50,
    });
  });

  test('winner overlay', async ({ page }) => {
    await startDemo();
    await page.goto('/');
    await page.waitForTimeout(500);

    // Manually show winner overlay for screenshot
    await page.evaluate(() => {
      const overlay = document.getElementById('winner-overlay');
      const winnerText = document.getElementById('winner-text');
      const finalScore = document.getElementById('final-score');
      if (overlay && winnerText && finalScore) {
        winnerText.textContent = 'VICTORY';
        finalScore.textContent = '5 - 3';
        overlay.classList.add('show');
      }
    });
    await page.waitForTimeout(500);

    // Hide confetti canvas (animated) and disable blink animation
    await page.evaluate(() => {
      const confetti = document.getElementById('confetti-canvas');
      if (confetti) confetti.style.display = 'none';
      // Disable all animations in winner overlay
      const blinkElement = document.querySelector('#winner-overlay [style*="animation: blink"]');
      if (blinkElement) (blinkElement as HTMLElement).style.animation = 'none';
      // Also hide the "Click anywhere to dismiss" text with blink animation
      const dismissText = document.querySelector('#winner-overlay div[style*="blink"]');
      if (dismissText) (dismissText as HTMLElement).style.animation = 'none';
    });

    await expect(page.locator('#winner-overlay')).toHaveScreenshot('winner-overlay.png', {
      maxDiffPixels: 200, // Allow for slight animation/font variations
      animations: 'disabled',
    });
  });
});
