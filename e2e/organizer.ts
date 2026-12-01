import { request, type Page } from '@playwright/test';

export async function organizerPost(path: string, expected = 200): Promise<void> {
  const token = process.env.TANK_BATTLE_ADMIN_TOKEN;
  if (!token) throw new Error('Set TANK_BATTLE_ADMIN_TOKEN for the local test server.');
  const context = await request.newContext({ baseURL: 'http://127.0.0.1:3001' });
  try {
    const response = await context.post(path, {
      headers: { Authorization: `Bearer ${token}` },
      maxRedirects: 0,
    });
    if (response.status() !== expected) throw new Error(`${path} returned ${response.status()}, expected ${expected}`);
  } finally {
    await context.dispose();
  }
}

export async function openRegistryLobby(page: Page): Promise<void> {
  await page.waitForFunction(() => typeof (window as Window & { showLobbyModal?: () => void }).showLobbyModal === 'function');
  await page.evaluate(() => (window as Window & { showLobbyModal: () => void }).showLobbyModal());
}
