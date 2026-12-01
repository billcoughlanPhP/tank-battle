import { organizerPost, openRegistryLobby } from './organizer';
import { test, expect } from '@playwright/test';
import * as http from 'http';
import * as path from 'path';
import * as os from 'os';

const BASE_URL = 'http://localhost:3001';
const DOWNLOADS = path.join(os.homedir(), 'Downloads');

// Helper to make HTTP requests
function httpRequest(method: string, path: string, body?: object): Promise<any> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function httpRequestWithHeader(method: string, path: string, headers: Record<string, string>): Promise<any> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: method,
      headers: headers,
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

test.describe('Tank Battle UI Screenshot Tour', () => {
  test.beforeEach(async ({ page }) => {
    // Reset server state
    await httpRequest('POST', '/test/reset');
    await page.goto('http://localhost:3001');
    await page.waitForTimeout(500);
  });

  test('1. Initial state - Waiting with demo', async ({ page }) => {
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-01-initial-waiting.png'),
      fullPage: true
    });
  });

  test('2. Lobby modal - Empty', async ({ page }) => {
    // Stop demo to get to waiting state
    await httpRequest('POST', '/game/demo/stop');
    await page.waitForTimeout(300);

    // Open lobby modal by clicking NEW GAME button
    await openRegistryLobby(page);
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-02-lobby-empty.png'),
      fullPage: true
    });
  });

  test('3. Lobby modal - With bots registered', async ({ page }) => {
    // Register some bots
    for (const name of ['Alpha', 'Bravo', 'Charlie']) {
      await httpRequest('POST', '/bot/register', { name });
    }

    // Stop demo and open lobby modal
    await httpRequest('POST', '/game/demo/stop');
    await page.waitForTimeout(300);

    await openRegistryLobby(page);
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-03-lobby-with-bots.png'),
      fullPage: true
    });
  });

  test('4. Two-player game running', async ({ page }) => {
    // Register and setup 2 bots
    const bot1 = await httpRequest('POST', '/bot/register', { name: 'Alpha' });
    const bot2 = await httpRequest('POST', '/bot/register', { name: 'Bravo' });

    // Assign to slots
    await httpRequest('POST', '/lobby/assign', { slotIndex: 0, botId: bot1.botId });
    await httpRequest('POST', '/lobby/assign', { slotIndex: 1, botId: bot2.botId });

    // Send heartbeats
    await httpRequestWithHeader('POST', '/bot/heartbeat', { 'x-api-key': bot1.apiKey });
    await httpRequestWithHeader('POST', '/bot/heartbeat', { 'x-api-key': bot2.apiKey });

    // Start game
    await organizerPost('/lobby/start');

    await page.waitForTimeout(2000);
    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-04-two-player-running.png'),
      fullPage: true
    });
  });

  test('5. Six-player game running', async ({ page }) => {
    const botNames = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
    const bots: any[] = [];

    // Register 6 bots
    for (const name of botNames) {
      const bot = await httpRequest('POST', '/bot/register', { name });
      bots.push(bot);
    }

    // Add 4 more slots
    for (let i = 0; i < 4; i++) {
      await httpRequest('POST', '/lobby/slot/add');
    }

    // Assign bots to slots
    for (let i = 0; i < bots.length; i++) {
      await httpRequest('POST', '/lobby/assign', { slotIndex: i, botId: bots[i].botId });
    }

    // Send heartbeats
    for (const bot of bots) {
      await httpRequestWithHeader('POST', '/bot/heartbeat', { 'x-api-key': bot.apiKey });
    }

    // Start game
    await organizerPost('/lobby/start');

    await page.waitForTimeout(2000);
    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-05-six-player-running.png'),
      fullPage: true
    });

    // Wait a bit more for some action
    await page.waitForTimeout(5000);
    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-06-six-player-mid-game.png'),
      fullPage: true
    });
  });

  test('6. Four-player game running', async ({ page }) => {
    const botNames = ['Alpha', 'Bravo', 'Charlie', 'Delta'];
    const bots: any[] = [];

    // Register 4 bots
    for (const name of botNames) {
      const bot = await httpRequest('POST', '/bot/register', { name });
      bots.push(bot);
    }

    // Add 2 more slots
    await httpRequest('POST', '/lobby/slot/add');
    await httpRequest('POST', '/lobby/slot/add');

    // Assign bots to slots
    for (let i = 0; i < bots.length; i++) {
      await httpRequest('POST', '/lobby/assign', { slotIndex: i, botId: bots[i].botId });
    }

    // Send heartbeats
    for (const bot of bots) {
      await httpRequestWithHeader('POST', '/bot/heartbeat', { 'x-api-key': bot.apiKey });
    }

    // Start game
    await organizerPost('/lobby/start');

    // Wait for game to run
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-07-four-player-running.png'),
      fullPage: true
    });
  });

  test('7. Demo mode after dismissing overlay', async ({ page }) => {
    // Start demo mode
    await organizerPost('/game/demo/start');

    await page.waitForTimeout(2000);
    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-08-demo-mode.png'),
      fullPage: true
    });
  });

  test('8. Lobby with 6 slots assigned', async ({ page }) => {
    const botNames = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
    const bots: any[] = [];

    // Register 6 bots
    for (const name of botNames) {
      const bot = await httpRequest('POST', '/bot/register', { name });
      bots.push(bot);
    }

    // Add 4 more slots
    for (let i = 0; i < 4; i++) {
      await httpRequest('POST', '/lobby/slot/add');
    }

    // Assign bots to slots
    for (let i = 0; i < bots.length; i++) {
      await httpRequest('POST', '/lobby/assign', { slotIndex: i, botId: bots[i].botId });
    }

    // Stop demo and open lobby modal
    await httpRequest('POST', '/game/demo/stop');
    await page.waitForTimeout(300);

    await openRegistryLobby(page);
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(DOWNLOADS, 'tour-09-lobby-6-players-assigned.png'),
      fullPage: true
    });
  });
});
