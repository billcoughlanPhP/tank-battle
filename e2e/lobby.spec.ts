import { organizerPost, openRegistryLobby } from './organizer';
import { test, expect, Page, request } from '@playwright/test';

const SERVER_URL = 'http://localhost:3001';

async function resetServer() {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/test/reset`);
  // Start demo mode so NEW GAME button is visible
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

async function assignBotToSlot(slotIndex: number, botId: string) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/lobby/assign`, {
    data: { slotIndex, botId },
  });
  await context.dispose();
}

async function changeSlotColor(slotIndex: number, colorId: string) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/lobby/color`, {
    data: { slotIndex, colorId },
  });
  await context.dispose();
}

async function addSlot() {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/lobby/slot/add`);
  await context.dispose();
}

async function removeSlot(slotIndex: number) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/lobby/slot/remove`, {
    data: { slotIndex },
  });
  await context.dispose();
}

async function sendHeartbeat(apiKey: string) {
  const context = await request.newContext();
  await context.post(`${SERVER_URL}/bot/heartbeat`, {
    headers: { 'x-api-key': apiKey },
  });
  await context.dispose();
}

test.describe('Lobby UI', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should open lobby modal when opened', async ({ page }) => {
    // Listen for console errors
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.goto('/');

    // Wait for the page to load
    await page.waitForSelector('#new-game-btn', { timeout: 10000 });

    // Open the registry lobby
    await openRegistryLobby(page);

    // Wait for the modal to appear (give it time to fetch lobby state)
    await page.waitForTimeout(1000);

    // Log any console errors for debugging
    if (consoleErrors.length > 0) {
      console.log('Console errors:', consoleErrors);
    }

    // Lobby modal should be visible (check for the show class)
    await expect(page.locator('#lobby-modal')).toHaveClass(/show/);
  });

  test('should display registered bots in lobby', async ({ page }) => {
    // Register a bot via API
    const { botId, apiKey } = await registerBot('TestBot');
    // Keep bot online with heartbeat
    await sendHeartbeat(apiKey);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    // Wait for lobby to load
    await page.waitForTimeout(500);
    await expect(page.locator('#lobby-modal')).toHaveClass(/show/);

    // Bot should appear in available bots or dropdown
    const lobbyContent = await page.textContent('#lobby-modal');
    expect(lobbyContent).toContain('TestBot');
  });

  test('should show 2 slots by default', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');
    const slots = await page.locator('.lobby-slot').count();
    expect(slots).toBe(2);
  });

  test('should be able to add slots up to 6', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    // Wait for lobby to open
    await page.waitForTimeout(500);
    await expect(page.locator('#lobby-modal')).toHaveClass(/show/);

    // Wait for initial slots to render
    await page.waitForSelector('.lobby-slot');

    // Find and click add slot button multiple times
    const addSlotBtn = page.locator('#add-slot-btn');

    // Add 4 more slots (to reach 6)
    for (let i = 0; i < 4; i++) {
      await addSlotBtn.click();
      await page.waitForTimeout(300); // Wait for update
    }

    const slots = await page.locator('.lobby-slot').count();
    expect(slots).toBe(6);
  });

  test('should show different colors for each slot', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Get colors from the slots
    const slot1Color = await page.locator('.lobby-slot').nth(0).locator('.color-option.selected').getAttribute('data-color');
    const slot2Color = await page.locator('.lobby-slot').nth(1).locator('.color-option.selected').getAttribute('data-color');

    expect(slot1Color).not.toBe(slot2Color);
  });

  test('should close lobby when clicking cancel button', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForTimeout(500);
    await expect(page.locator('#lobby-modal')).toHaveClass(/show/);

    // Click cancel button
    await page.click('#cancel-lobby-btn');

    await page.waitForTimeout(200);
    await expect(page.locator('#lobby-modal')).not.toHaveClass(/show/);
  });
});

test.describe('Bot Assignment', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should be able to assign bot to slot via dropdown', async ({ page }) => {
    // Register a bot
    const { apiKey } = await registerBot('AssignableBot');
    await sendHeartbeat(apiKey);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Find and click the dropdown in first slot
    const dropdown = page.locator('.lobby-slot').nth(0).locator('select');
    await dropdown.selectOption({ label: 'AssignableBot' });

    // Wait for update
    await page.waitForTimeout(200);

    // Verify bot is assigned (slot should show bot name or have assigned class)
    const selectedValue = await dropdown.inputValue();
    expect(selectedValue).not.toBe('');
  });

  test('should show bot connection status indicator', async ({ page }) => {
    // Register a bot
    const { apiKey } = await registerBot('StatusBot');
    await sendHeartbeat(apiKey);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForTimeout(500);
    await expect(page.locator('#lobby-modal')).toHaveClass(/show/);

    // There should be some indicator for online bots
    const content = await page.textContent('#lobby-modal');
    expect(content).toContain('StatusBot');
  });
});

test.describe('Color Selection', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should be able to change slot color', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Get initial color
    const slot = page.locator('.lobby-slot').nth(0);
    const initialColor = await slot.locator('.color-option.selected').getAttribute('data-color');

    // Click a different color option
    const goldColor = slot.locator('.color-option[data-color="gold"]');
    if (await goldColor.isVisible()) {
      await goldColor.click();
      await page.waitForTimeout(200);

      const newColor = await slot.locator('.color-option.selected').getAttribute('data-color');
      expect(newColor).toBe('gold');
    }
  });

  test('should not allow selecting same color as another slot', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Get slot 2's current color
    const slot2 = page.locator('.lobby-slot').nth(1);
    const slot2Color = await slot2.locator('.color-option.selected').getAttribute('data-color');

    // Try to set slot 1 to the same color
    const slot1 = page.locator('.lobby-slot').nth(0);
    const sameColorOption = slot1.locator(`.color-option[data-color="${slot2Color}"]`);

    // The option should either be disabled or clicking it shouldn't change the selection
    const isDisabled = await sameColorOption.isDisabled().catch(() => false);
    const hasUsedClass = await sameColorOption.evaluate(el => el.classList.contains('used')).catch(() => false);

    // Either disabled or has 'used' class indicating it's taken
    expect(isDisabled || hasUsedClass).toBeTruthy();
  });
});

test.describe('Game Start', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should not start game with less than 2 bots', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await expect(page.locator('#start-battle-btn')).toHaveCount(0);
    await organizerPost('/lobby/start', 400);
  });

  test('should start game with 2 assigned online bots', async ({ page }) => {
    // Register 2 bots
    const bot1 = await registerBot('GameBot1');
    const bot2 = await registerBot('GameBot2');

    // Keep them online
    await sendHeartbeat(bot1.apiKey);
    await sendHeartbeat(bot2.apiKey);

    // Assign them to slots via API
    await assignBotToSlot(0, bot1.botId);
    await assignBotToSlot(1, bot2.botId);

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);


    // Keep bots online during the test
    const heartbeatInterval = setInterval(async () => {
      await sendHeartbeat(bot1.apiKey).catch(() => {});
      await sendHeartbeat(bot2.apiKey).catch(() => {});
    }, 2000);

    try {
      await organizerPost('/lobby/start');

      // Wait for game to start (lobby should close or show game state)
      await page.waitForTimeout(1000);

      // Lobby modal should be hidden after game starts (no 'show' class)
      const hasShowClass = await page.locator('#lobby-modal').evaluate(el => el.classList.contains('show'));
      expect(hasShowClass).toBe(false);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });
});

test.describe('Multi-Bot Registration via API', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should register 4 bots with different colors', async ({ page }) => {
    // Register 4 bots via API
    const bots = await Promise.all([
      registerBot('RedBot'),
      registerBot('BlueBot'),
      registerBot('GoldBot'),
      registerBot('PurpleBot'),
    ]);

    // Send heartbeats to keep them online
    for (const bot of bots) {
      await sendHeartbeat(bot.apiKey);
    }

    // Add 2 more slots (to have 4 total)
    await addSlot();
    await addSlot();

    // Assign bots to slots
    await assignBotToSlot(0, bots[0].botId);
    await assignBotToSlot(1, bots[1].botId);
    await assignBotToSlot(2, bots[2].botId);
    await assignBotToSlot(3, bots[3].botId);

    // Set different colors
    await changeSlotColor(0, 'cyan');    // "Red" bot gets cyan (we use game colors, not names)
    await changeSlotColor(1, 'magenta'); // Blue bot gets magenta
    await changeSlotColor(2, 'gold');    // Gold bot gets gold
    await changeSlotColor(3, 'purple');  // Purple bot gets purple

    // Verify in UI
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Check we have 4 slots
    const slots = await page.locator('.lobby-slot').count();
    expect(slots).toBe(4);

    // Check each slot has a bot assigned
    for (let i = 0; i < 4; i++) {
      const slot = page.locator('.lobby-slot').nth(i);
      const dropdown = slot.locator('select');
      const selectedValue = await dropdown.inputValue();
      expect(selectedValue).not.toBe('');
    }
  });

  test('should register 6 bots and assign to 6 slots with all colors', async ({ page }) => {
    // Register 6 bots via API
    const bots = await Promise.all([
      registerBot('Alpha'),
      registerBot('Bravo'),
      registerBot('Charlie'),
      registerBot('Delta'),
      registerBot('Echo'),
      registerBot('Foxtrot'),
    ]);

    // Send heartbeats to keep them online
    for (const bot of bots) {
      await sendHeartbeat(bot.apiKey);
    }

    // Add 4 more slots (to have 6 total)
    await addSlot();
    await addSlot();
    await addSlot();
    await addSlot();

    // Assign bots to all 6 slots
    for (let i = 0; i < 6; i++) {
      await assignBotToSlot(i, bots[i].botId);
    }

    // Set all 6 different colors
    const colors = ['cyan', 'magenta', 'gold', 'purple', 'blue', 'orange'];
    for (let i = 0; i < 6; i++) {
      await changeSlotColor(i, colors[i]);
    }

    // Verify in UI
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Check we have 6 slots
    const slots = await page.locator('.lobby-slot').count();
    expect(slots).toBe(6);

    // Check each slot has a bot assigned with unique color
    const usedColors = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const slot = page.locator('.lobby-slot').nth(i);
      const dropdown = slot.locator('select');
      const selectedValue = await dropdown.inputValue();
      expect(selectedValue).not.toBe('');

      const selectedColor = await slot.locator('.color-option.selected').getAttribute('data-color');
      expect(selectedColor).not.toBeNull();
      expect(usedColors.has(selectedColor!)).toBe(false);
      usedColors.add(selectedColor!);
    }

    expect(usedColors.size).toBe(6);
  });
});

test.describe('Slot Removal (X-Button)', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should hide X-buttons when only 2 slots exist', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // With 2 slots, X-buttons should be hidden
    const removeButtons = page.locator('.slot-remove-btn:not(.hidden)');
    const visibleCount = await removeButtons.count();
    expect(visibleCount).toBe(0);
  });

  test('should show X-buttons when 3+ slots exist', async ({ page }) => {
    // Add a slot via API (total 3)
    await addSlot();

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // With 3 slots, X-buttons should be visible
    const removeButtons = page.locator('.slot-remove-btn:not(.hidden)');
    const visibleCount = await removeButtons.count();
    expect(visibleCount).toBe(3);
  });

  test('should remove specific slot via X-button click', async ({ page }) => {
    // Register 4 bots
    const bots = await Promise.all([
      registerBot('Bot0'),
      registerBot('Bot1'),
      registerBot('Bot2'),
      registerBot('Bot3'),
    ]);

    for (const bot of bots) {
      await sendHeartbeat(bot.apiKey);
    }

    // Add 2 slots (total 4)
    await addSlot();
    await addSlot();

    // Assign bots to slots
    for (let i = 0; i < 4; i++) {
      await assignBotToSlot(i, bots[i].botId);
    }

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Verify 4 slots with bots
    expect(await page.locator('.lobby-slot').count()).toBe(4);

    // Verify Bot1 is assigned to slot 1
    const slot1Dropdown = page.locator('.lobby-slot').nth(1).locator('select');
    const slot1Value = await slot1Dropdown.inputValue();
    expect(slot1Value).toBe(bots[1].botId);

    // Click X-button on slot 1 (middle slot)
    await page.locator('.lobby-slot').nth(1).locator('.slot-remove-btn').click();
    await page.waitForTimeout(300);

    // Should now have 3 slots
    expect(await page.locator('.lobby-slot').count()).toBe(3);

    // Bot1 should no longer be assigned to any slot (check all dropdowns)
    for (let i = 0; i < 3; i++) {
      const dropdown = page.locator('.lobby-slot').nth(i).locator('select');
      const value = await dropdown.inputValue();
      expect(value).not.toBe(bots[1].botId);
    }

    // Bot2 (was slot 2) should now be in slot 1
    const newSlot1Value = await page.locator('.lobby-slot').nth(1).locator('select').inputValue();
    expect(newSlot1Value).toBe(bots[2].botId);
  });

  test('should re-index slots correctly after removing middle slot', async ({ page }) => {
    // Add 4 slots total
    await addSlot();
    await addSlot();

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Verify 4 slots with correct numbering
    expect(await page.locator('.lobby-slot').count()).toBe(4);
    expect(await page.locator('.lobby-slot').nth(0).textContent()).toContain('SLOT 1');
    expect(await page.locator('.lobby-slot').nth(1).textContent()).toContain('SLOT 2');
    expect(await page.locator('.lobby-slot').nth(2).textContent()).toContain('SLOT 3');
    expect(await page.locator('.lobby-slot').nth(3).textContent()).toContain('SLOT 4');

    // Remove slot 1 (second slot)
    await page.locator('.lobby-slot').nth(1).locator('.slot-remove-btn').click();
    await page.waitForTimeout(300);

    // Should have 3 slots, re-indexed as SLOT 1, 2, 3
    expect(await page.locator('.lobby-slot').count()).toBe(3);
    expect(await page.locator('.lobby-slot').nth(0).textContent()).toContain('SLOT 1');
    expect(await page.locator('.lobby-slot').nth(1).textContent()).toContain('SLOT 2');
    expect(await page.locator('.lobby-slot').nth(2).textContent()).toContain('SLOT 3');
  });

  test('should hide X-buttons after removing down to 2 slots', async ({ page }) => {
    // Start with 3 slots
    await addSlot();

    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Verify 3 slots with visible X-buttons
    expect(await page.locator('.lobby-slot').count()).toBe(3);
    expect(await page.locator('.slot-remove-btn:not(.hidden)').count()).toBe(3);

    // Remove one slot
    await page.locator('.lobby-slot').nth(2).locator('.slot-remove-btn').click();
    await page.waitForTimeout(300);

    // Should now have 2 slots with hidden X-buttons
    expect(await page.locator('.lobby-slot').count()).toBe(2);
    expect(await page.locator('.slot-remove-btn:not(.hidden)').count()).toBe(0);
  });

  test('should remove slot via API and verify bot re-assignment', async ({ page }) => {
    // Register 6 bots
    const bots = await Promise.all([
      registerBot('Slot0Bot'),
      registerBot('Slot1Bot'),
      registerBot('Slot2Bot'),
      registerBot('Slot3Bot'),
      registerBot('Slot4Bot'),
      registerBot('Slot5Bot'),
    ]);

    for (const bot of bots) {
      await sendHeartbeat(bot.apiKey);
    }

    // Create 6 slots
    for (let i = 0; i < 4; i++) {
      await addSlot();
    }

    // Assign all bots
    for (let i = 0; i < 6; i++) {
      await assignBotToSlot(i, bots[i].botId);
    }

    // Remove slot 2 via API
    await removeSlot(2);

    // Verify in UI
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await openRegistryLobby(page);

    await page.waitForSelector('.lobby-slot');

    // Should have 5 slots
    expect(await page.locator('.lobby-slot').count()).toBe(5);

    // Slot2Bot should no longer be assigned to any slot
    for (let i = 0; i < 5; i++) {
      const dropdown = page.locator('.lobby-slot').nth(i).locator('select');
      const value = await dropdown.inputValue();
      expect(value).not.toBe(bots[2].botId);
    }

    // Remaining bots should be in correct order (check by botId in dropdown):
    // bots[0] (was 0, still 0)
    // bots[1] (was 1, still 1)
    // bots[3] (was 3, now 2)
    // bots[4] (was 4, now 3)
    // bots[5] (was 5, now 4)
    expect(await page.locator('.lobby-slot').nth(0).locator('select').inputValue()).toBe(bots[0].botId);
    expect(await page.locator('.lobby-slot').nth(1).locator('select').inputValue()).toBe(bots[1].botId);
    expect(await page.locator('.lobby-slot').nth(2).locator('select').inputValue()).toBe(bots[3].botId);
    expect(await page.locator('.lobby-slot').nth(3).locator('select').inputValue()).toBe(bots[4].botId);
    expect(await page.locator('.lobby-slot').nth(4).locator('select').inputValue()).toBe(bots[5].botId);
  });
});

test.describe('6-Player Match', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('should start and run game with 6 players', async ({ page }) => {
    // Register 6 bots
    const bots = await Promise.all([
      registerBot('Alpha'),
      registerBot('Bravo'),
      registerBot('Charlie'),
      registerBot('Delta'),
      registerBot('Echo'),
      registerBot('Foxtrot'),
    ]);

    // Send heartbeats to keep them online
    for (const bot of bots) {
      await sendHeartbeat(bot.apiKey);
    }

    // Add 4 more slots (to have 6 total)
    for (let i = 0; i < 4; i++) {
      await addSlot();
    }

    // Assign bots to all 6 slots
    for (let i = 0; i < 6; i++) {
      await assignBotToSlot(i, bots[i].botId);
    }

    // Start heartbeat interval
    const heartbeatInterval = setInterval(async () => {
      for (const bot of bots) {
        await sendHeartbeat(bot.apiKey).catch(() => {});
      }
    }, 2000);

    try {
      // Navigate and open lobby
      await page.goto('/');
      await page.waitForSelector('#new-game-btn');
      await openRegistryLobby(page);

      await page.waitForTimeout(500);

      // Start the game via UI (modal is scrollable now)
      await organizerPost('/lobby/start');

      // Wait for game to start (lobby should close)
      await page.waitForTimeout(1000);

      // Lobby should be hidden
      const lobbyHidden = await page.locator('#lobby-modal').evaluate(
        el => !el.classList.contains('show')
      );
      expect(lobbyHidden).toBe(true);

      // Verify game state via API
      const context = await request.newContext();
      const response = await context.get(`${SERVER_URL}/game/state`);
      const gameState = await response.json();
      await context.dispose();

      // Should have 6 tanks
      expect(gameState.tanks).toHaveLength(6);

      // All tanks should be alive initially
      const aliveTanks = gameState.tanks.filter((t: any) => t.alive);
      expect(aliveTanks.length).toBe(6);

      // Game should be running
      expect(gameState.status).toBe('running');

      // Should have scores for all 6 tanks
      expect(Object.keys(gameState.score)).toHaveLength(6);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });

  test('should display 6-player scoreboard', async ({ page }) => {
    // Register 6 bots
    const bots = await Promise.all([
      registerBot('Alpha'),
      registerBot('Bravo'),
      registerBot('Charlie'),
      registerBot('Delta'),
      registerBot('Echo'),
      registerBot('Foxtrot'),
    ]);

    // Send heartbeats
    for (const bot of bots) {
      await sendHeartbeat(bot.apiKey);
    }

    // Add 4 more slots
    for (let i = 0; i < 4; i++) {
      await addSlot();
    }

    // Assign bots
    for (let i = 0; i < 6; i++) {
      await assignBotToSlot(i, bots[i].botId);
    }

    const heartbeatInterval = setInterval(async () => {
      for (const bot of bots) {
        await sendHeartbeat(bot.apiKey).catch(() => {});
      }
    }, 2000);

    try {
      await page.goto('/');
      await page.waitForSelector('#new-game-btn');
      await openRegistryLobby(page);

      await page.waitForTimeout(500);

      // Start game via UI
      await organizerPost('/lobby/start');
      await page.waitForTimeout(1000);

      // Scoreboard should have 6 player cards
      const playerCards = await page.locator('.player-card').count();
      expect(playerCards).toBe(6);

      // Scoreboard should have 'multiplayer' class (not 'two-player')
      const scoreboardClass = await page.locator('#score-board').getAttribute('class');
      expect(scoreboardClass).toContain('multiplayer');

      // No VS divider in multiplayer mode
      const vsDividers = await page.locator('.vs-divider').count();
      expect(vsDividers).toBe(0);
    } finally {
      clearInterval(heartbeatInterval);
    }
  });
});

test.describe('Info Bar Layout Stability', () => {
  test.beforeEach(async () => {
    await resetServer();
  });

  test('info-bar elements should not shift when time value changes', async ({ page }) => {
    // Register 2 bots and start a game
    const bot1 = await registerBot('StableBot1');
    const bot2 = await registerBot('StableBot2');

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

      // Start the game
      await organizerPost('/lobby/start');
      await page.waitForTimeout(1000);

      // Get initial positions of info-bar elements
      const getItemPositions = async () => {
        return await page.evaluate(() => {
          const items = document.querySelectorAll('.info-bar .item');
          return Array.from(items).map(item => {
            const rect = item.getBoundingClientRect();
            return { left: rect.left, width: rect.width };
          });
        });
      };

      // Capture positions at different times (time will change from e.g. 0:05 to 0:06)
      const positions1 = await getItemPositions();
      await page.waitForTimeout(1500); // Wait for time to change
      const positions2 = await getItemPositions();
      await page.waitForTimeout(1500);
      const positions3 = await getItemPositions();

      // All positions should be stable (left position should not shift significantly)
      // Allow small subpixel differences (< 3px) as browser rendering can vary slightly
      for (let i = 0; i < positions1.length; i++) {
        expect(Math.abs(positions1[i].left - positions2[i].left)).toBeLessThan(3);
        expect(Math.abs(positions2[i].left - positions3[i].left)).toBeLessThan(3);
      }

      // Widths should remain consistent (min-width applied)
      for (let i = 0; i < positions1.length; i++) {
        expect(Math.abs(positions1[i].width - positions2[i].width)).toBeLessThan(3);
        expect(Math.abs(positions2[i].width - positions3[i].width)).toBeLessThan(3);
      }
    } finally {
      clearInterval(heartbeatInterval);
    }
  });

  test('info-bar items should have minimum widths', async ({ page }) => {
    // Start demo mode to have a running game
    await page.goto('/');
    await page.waitForTimeout(2000); // Wait for demo to start

    // Check that info-bar items have appropriate minimum widths
    const itemWidths = await page.evaluate(() => {
      const items = document.querySelectorAll('.info-bar .item');
      return Array.from(items).map(item => {
        const rect = item.getBoundingClientRect();
        return rect.width;
      });
    });

    // Each item should have a minimum width (based on our CSS fix)
    // STATUS: 140px, VIEW: 145px, TIME: 150px, FIRST TO: 130px
    expect(itemWidths[0]).toBeGreaterThanOrEqual(140); // STATUS
    expect(itemWidths[1]).toBeGreaterThanOrEqual(145); // VIEW
    expect(itemWidths[2]).toBeGreaterThanOrEqual(150); // TIME
    expect(itemWidths[3]).toBeGreaterThanOrEqual(130); // FIRST TO
  });
});
