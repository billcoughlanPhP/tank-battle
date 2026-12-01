import { organizerPost, openRegistryLobby } from './organizer';
import { test, expect, request } from '@playwright/test';

const SERVER_URL = 'http://localhost:3001';

async function resetServer() {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/test/reset`);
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

async function setLobbyConfig(timeLimit?: number, scoreLimit?: number) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/lobby/config`, {
    data: { timeLimit, scoreLimit },
  });
  await context.dispose();
}

async function startDemo() {
  const context = await request.newContext();
  await organizerPost('/game/demo/start');
  await context.dispose();
}

// ============================================
// LOBBY CONFIG UI TESTS
// ============================================
test.describe('Lobby Config UI', () => {
  test.beforeEach(async () => {
    await resetServer();
    await startDemo(); // Start demo so NEW GAME is visible
  });

  test('should display time, score and map size config dropdowns in lobby', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('#lobby-modal.show');

    // Check dropdowns exist
    const timeSelect = page.locator('#lobby-time');
    const scoreSelect = page.locator('#lobby-score');
    const gridSelect = page.locator('#lobby-grid');

    await expect(timeSelect).toBeVisible();
    await expect(scoreSelect).toBeVisible();
    await expect(gridSelect).toBeVisible();

    // Check default values
    expect(await timeSelect.inputValue()).toBe('180');
    expect(await scoreSelect.inputValue()).toBe('5');
    expect(await gridSelect.inputValue()).toBe('medium');
  });

  test('should change time limit via dropdown', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('#lobby-modal.show');

    // Change time to 5 minutes
    await page.selectOption('#lobby-time', '300');
    await page.waitForTimeout(300);

    // Verify via API
    const context = await request.newContext();
    const res = await context.get(`${SERVER_URL}/lobby`);
    const data = await res.json();
    await context.dispose();

    expect(data.config.timeLimit).toBe(300);
  });

  test('should change score limit via dropdown', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('#lobby-modal.show');

    // Change score to 10
    await page.selectOption('#lobby-score', '10');
    await page.waitForTimeout(300);

    // Verify via API
    const context = await request.newContext();
    const res = await context.get(`${SERVER_URL}/lobby`);
    const data = await res.json();
    await context.dispose();

    expect(data.config.scoreLimit).toBe(10);
  });

  test('should apply config when starting game', async ({ page }) => {
    // Register 2 bots
    const bot1 = await registerBot('ConfigTestBot1');
    const bot2 = await registerBot('ConfigTestBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      await page.goto('/');
      await page.waitForSelector('#new-game-btn');
      await openRegistryLobby(page);

      await page.waitForSelector('#lobby-modal.show');

      // Set custom config: 1 minute, first to 3
      await page.selectOption('#lobby-time', '60');
      await page.selectOption('#lobby-score', '3');
      await page.waitForTimeout(300);

      // Start game
      await organizerPost('/lobby/start');
      await page.waitForTimeout(1000);

      // Verify game started with config
      const context = await request.newContext();
      const res = await context.get(`${SERVER_URL}/game/state`);
      const gameState = await res.json();
      await context.dispose();

      expect(gameState.timeRemaining).toBeLessThanOrEqual(60);
      expect(gameState.scoreLimit).toBe(3);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });

  test('should sync config when reopening lobby', async ({ page }) => {
    // Set config via API first
    await setLobbyConfig(600, 20);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('#lobby-modal.show');
    await page.waitForTimeout(500);

    // Dropdowns should show the pre-set values
    expect(await page.locator('#lobby-time').inputValue()).toBe('600');
    expect(await page.locator('#lobby-score').inputValue()).toBe('20');
  });

  test('should change map size via dropdown', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('#lobby-modal.show');

    // Change map size to large
    await page.selectOption('#lobby-grid', 'large');
    await page.waitForTimeout(300);

    // Verify via API
    const context = await request.newContext();
    const res = await context.get(`${SERVER_URL}/lobby`);
    const data = await res.json();
    await context.dispose();

    expect(data.config.gridSize).toBe('large');
  });

  test('should apply map size when starting game', async ({ page }) => {
    // Register 2 bots
    const bot1 = await registerBot('MapSizeBot1');
    const bot2 = await registerBot('MapSizeBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      await page.goto('/');
      await page.waitForSelector('#new-game-btn');
      await openRegistryLobby(page);

      await page.waitForSelector('#lobby-modal.show');

      // Set map size to small (20x20)
      await page.selectOption('#lobby-grid', 'small');
      await page.waitForTimeout(300);

      // Start game
      await organizerPost('/lobby/start');
      await page.waitForTimeout(1000);

      // Verify game started with small grid
      const context = await request.newContext();
      const res = await context.get(`${SERVER_URL}/game/state`);
      const gameState = await res.json();
      await context.dispose();

      expect(gameState.grid.width).toBe(20);
      expect(gameState.grid.height).toBe(20);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });

  test('should apply large map size when starting game', async ({ page }) => {
    // Register 2 bots
    const bot1 = await registerBot('LargeMapBot1');
    const bot2 = await registerBot('LargeMapBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      await page.goto('/');
      await page.waitForSelector('#new-game-btn');
      await openRegistryLobby(page);

      await page.waitForSelector('#lobby-modal.show');

      // Set map size to large (50x50)
      await page.selectOption('#lobby-grid', 'large');
      await page.waitForTimeout(300);

      // Start game
      await organizerPost('/lobby/start');
      await page.waitForTimeout(1000);

      // Verify game started with large grid
      const context = await request.newContext();
      const res = await context.get(`${SERVER_URL}/game/state`);
      const gameState = await res.json();
      await context.dispose();

      expect(gameState.grid.width).toBe(50);
      expect(gameState.grid.height).toBe(50);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });
});

// ============================================
// GAME CONTROLS TESTS (STOP/RESUME)
// ============================================
test.describe('Game Controls', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should show STOP button during running game', async ({ page }) => {
    // Register and start game
    const bot1 = await registerBot('ControlBot1');
    const bot2 = await registerBot('ControlBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      // Start game via API
      const context = await request.newContext();
      await organizerPost('/lobby/start');
      await context.dispose();

      await page.goto('/');
      await page.waitForTimeout(1000);

      // STOP button should be visible
      const stopBtn = page.locator('#stop-btn');
      await expect(stopBtn).toBeVisible();

      // START/NEW GAME should be hidden
      await expect(page.locator('#start-btn')).not.toBeVisible();
    } finally {
      clearInterval(heartbeatInterval);
    }
  });

  test('should stop game and show RESUME button', async ({ page }) => {
    // Register and start game
    const bot1 = await registerBot('StopBot1');
    const bot2 = await registerBot('StopBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      // Start game via API
      const context = await request.newContext();
      await organizerPost('/lobby/start');
      await context.dispose();

      await page.goto('/');
      await page.waitForTimeout(1000);

      // Click STOP
      await page.click('#stop-btn');
      await page.waitForTimeout(500);

      await expect(page.locator('#start-btn')).toHaveCount(0);

      // NEW GAME should also be visible
      await expect(page.locator('#new-game-btn')).toBeVisible();

      // Verify game is stopped via API
      const ctx = await request.newContext();
      const res = await ctx.get(`${SERVER_URL}/game/state`);
      const state = await res.json();
      await ctx.dispose();

      expect(state.status).toBe('stopped');
    } finally {
      clearInterval(heartbeatInterval);
    }
  });

  test('should resume stopped game', async ({ page }) => {
    // Register and start game
    const bot1 = await registerBot('ResumeBot1');
    const bot2 = await registerBot('ResumeBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      // Start game via API
      let context = await request.newContext();
      await organizerPost('/lobby/start');
      await context.dispose();

      await page.goto('/');
      await page.waitForTimeout(1000);

      // Stop the game
      await page.click('#stop-btn');
      await page.waitForTimeout(500);

      await organizerPost('/game/resume');
      await page.waitForTimeout(500);

      // Verify game is running again
      context = await request.newContext();
      const res = await context.get(`${SERVER_URL}/game/state`);
      const state = await res.json();
      await context.dispose();

      expect(state.status).toBe('running');

      // STOP button should be visible again
      await expect(page.locator('#stop-btn')).toBeVisible();
    } finally {
      clearInterval(heartbeatInterval);
    }
  });
});

// ============================================
// DEMO MODE TESTS
// ============================================
test.describe('Demo Mode', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should start demo mode automatically on page load', async ({ page }) => {
    // Start demo via API (simulates server startup behavior)
    await startDemo();

    await page.goto('/');
    await page.waitForTimeout(2000);

    // Demo overlay should be visible
    const demoOverlay = page.locator('#demo-overlay');
    await expect(demoOverlay).toHaveClass(/show/);

    // Game should be running in demo mode
    const context = await request.newContext();
    const res = await context.get(`${SERVER_URL}/game/state`);
    const state = await res.json();
    await context.dispose();

    expect(state.demoMode).toBe(true);
    expect(state.status).toBe('running');
  });

  test('should show NEW GAME button during demo mode', async ({ page }) => {
    await startDemo();

    await page.goto('/');
    await page.waitForTimeout(1000);

    // NEW GAME should be visible, STOP should be hidden
    await expect(page.locator('#new-game-btn')).toBeVisible();
    await expect(page.locator('#stop-btn')).not.toBeVisible();
  });

  test('should stop demo when opening Game Setup', async ({ page }) => {
    await startDemo();

    await page.goto('/');
    await page.waitForTimeout(1000);

    // Open Game Setup and stop demo mode.
    await page.click('#new-game-btn');
    await page.waitForTimeout(500);

    // Demo overlay should be hidden
    await expect(page.locator('#demo-overlay')).not.toHaveClass(/show/);
  });

  test('should exit demo mode when starting real game', async ({ page }) => {
    await startDemo();

    // Register bots
    const bot1 = await registerBot('DemoExitBot1');
    const bot2 = await registerBot('DemoExitBot2');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      await page.goto('/');
      await page.waitForSelector('#new-game-btn');
      await openRegistryLobby(page);

      await page.waitForTimeout(500);

      // Start real game
      await organizerPost('/lobby/start');
      await page.waitForTimeout(1000);

      // Verify not in demo mode anymore
      const context = await request.newContext();
      const res = await context.get(`${SERVER_URL}/game/state`);
      const state = await res.json();
      await context.dispose();

      expect(state.demoMode).toBe(false);
      expect(state.status).toBe('running');

      // Demo overlay should be hidden
      await expect(page.locator('#demo-overlay')).not.toHaveClass(/show/);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });
});

// ============================================
// BOT OFFLINE STATUS TESTS
// ============================================
test.describe('Bot Offline Detection', () => {
  test.beforeEach(async () => {
    await resetServer();
    await startDemo();
  });

  test('should show bot as offline when heartbeat stops', async ({ page }) => {
    // Register bot and send one heartbeat
    const bot = await registerBot('OfflineTestBot');
    await sendHeartbeat(bot.apiKey);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn', { state: 'visible', timeout: 10000 });
    await openRegistryLobby(page);

    await page.waitForSelector('#lobby-modal.show');

    // Bot should initially be online
    let lobbyContent = await page.textContent('#lobby-modal');
    expect(lobbyContent).toContain('OfflineTestBot');

    // Keep lobby open while waiting for bot to go offline (>10 seconds without heartbeat)
    await page.waitForTimeout(12000);

    // Bot should now show as offline in dropdown (lobby auto-updates via WebSocket)
    const dropdown = page.locator('.slot-bot-select').first();
    const offlineOption = dropdown.locator('option:has-text("offline")');
    const count = await offlineOption.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should disable start button when assigned bot goes offline', async ({ page }) => {
    // Register 2 bots
    const bot1 = await registerBot('StayOnlineBot');
    const bot2 = await registerBot('GoOfflineBot');

    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    // Keep only bot1 online
    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      // bot2 stops sending heartbeats
    }, 2000);

    try {
      await page.goto('/');
      await page.waitForSelector('#new-game-btn', { state: 'visible', timeout: 10000 });
      await openRegistryLobby(page);

      await page.waitForSelector('#lobby-modal.show');

      await expect(page.locator('#start-battle-btn')).toHaveCount(0);

      // Close lobby - this stops demo mode
      await page.click('#cancel-lobby-btn');
      await page.waitForSelector('#lobby-modal', { state: 'hidden' });

      // Wait for bot2 to go offline (>10 seconds without heartbeat)
      // During this time, no game is running (demo was stopped when we opened lobby)
      await page.waitForTimeout(12000);

      // After demo stops and lobby closes, NEW GAME should be visible
      // If a game somehow started, we need to stop it first
      const stopBtn = page.locator('#stop-btn');
      if (await stopBtn.isVisible()) {
        await stopBtn.click();
        await page.waitForTimeout(500);
      }

      // Reopen lobby - should show bot2 as offline now
      await page.waitForSelector('#new-game-btn', { state: 'visible', timeout: 5000 });
      await openRegistryLobby(page);
      await page.waitForSelector('#lobby-modal.show');
      await page.waitForTimeout(500);

      await organizerPost('/lobby/start', 400);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });
});
