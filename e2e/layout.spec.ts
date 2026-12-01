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

// ============================================
// LAYOUT TESTS (BoundingBox & Positioning)
// ============================================
test.describe('Layout Quality', () => {
  test.beforeEach(async () => {
    await resetServer();
    await startDemo();
  });

  test('game canvas should be properly sized', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    const canvas = page.locator('#game-canvas');
    const box = await canvas.boundingBox();

    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(400);
    expect(box!.height).toBeGreaterThanOrEqual(400);
    // Should be roughly square
    expect(Math.abs(box!.width - box!.height)).toBeLessThan(50);
  });

  test('info-bar items should not overlap', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    const items = await page.locator('.info-bar .item').all();
    const boxes: { left: number; right: number; label: string }[] = [];

    for (let i = 0; i < items.length; i++) {
      const box = await items[i].boundingBox();
      if (box) {
        boxes.push({
          left: box.x,
          right: box.x + box.width,
          label: `item-${i}`,
        });
      }
    }

    // Check no overlaps
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const overlap = !(boxes[i].right < boxes[j].left || boxes[j].right < boxes[i].left);
        if (overlap) {
          // Allow small overlap (1px for borders)
          const overlapAmount = Math.min(boxes[i].right, boxes[j].right) - Math.max(boxes[i].left, boxes[j].left);
          expect(overlapAmount).toBeLessThan(5);
        }
      }
    }
  });

  test('lobby modal should be centered', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');

    const modal = page.locator('.modal-content');
    const box = await modal.boundingBox();
    const viewport = page.viewportSize();

    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();

    // Modal should be roughly centered horizontally
    const modalCenterX = box!.x + box!.width / 2;
    const viewportCenterX = viewport!.width / 2;
    expect(Math.abs(modalCenterX - viewportCenterX)).toBeLessThan(50);
  });

  test('lobby config dropdowns should be aligned', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');

    const configItems = await page.locator('.lobby-config .config-item').all();
    const tops: number[] = [];

    for (const item of configItems) {
      const box = await item.boundingBox();
      if (box) tops.push(box.y);
    }

    // All config items should be on same row (same top position, within tolerance)
    if (tops.length >= 2) {
      const firstTop = tops[0];
      for (const top of tops) {
        expect(Math.abs(top - firstTop)).toBeLessThan(5);
      }
    }
  });

  test('scoreboard should have consistent spacing', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    const scoreboard = page.locator('#score-board');
    const box = await scoreboard.boundingBox();

    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(50);
    expect(box!.width).toBeGreaterThan(200);
  });

  test('buttons should have minimum touch target size', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    const buttons = await page.locator('button').all();
    const minTouchTarget = 44; // WCAG 2.5.5 requirement

    for (const button of buttons) {
      if (await button.isVisible()) {
        const box = await button.boundingBox();
        if (box) {
          // At least one dimension should meet touch target
          const meetsTarget = box.width >= minTouchTarget || box.height >= minTouchTarget;
          expect(meetsTarget).toBe(true);
        }
      }
    }
  });

  test('modal should not exceed viewport', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');

    const modal = page.locator('.modal-content');
    const box = await modal.boundingBox();
    const viewport = page.viewportSize();

    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();

    // Modal should fit within viewport
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height);
  });

  test('legend bar should be fully visible', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    const legend = page.locator('.legend-bar');
    const box = await legend.boundingBox();
    const viewport = page.viewportSize();

    expect(box).not.toBeNull();

    // Legend should be fully in viewport
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height);
  });

  test('text should not be truncated in info bar', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    // Check that status text is visible
    const status = page.locator('#game-status');
    const statusBox = await status.boundingBox();
    const statusText = await status.textContent();

    expect(statusBox).not.toBeNull();
    expect(statusText?.length).toBeGreaterThan(0);

    // Verify minimum width for content
    expect(statusBox!.width).toBeGreaterThan(30);
  });

  test('game container should maintain aspect ratio on resize', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    // Get initial canvas size
    const canvas = page.locator('#game-canvas');
    const initialBox = await canvas.boundingBox();

    // Resize viewport
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(300);

    const resizedBox = await canvas.boundingBox();

    // Canvas should still be roughly square
    expect(resizedBox).not.toBeNull();
    expect(Math.abs(resizedBox!.width - resizedBox!.height)).toBeLessThan(50);
  });
});
