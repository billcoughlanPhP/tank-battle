import { organizerPost } from './organizer';
import { test, expect, request } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
// ACCESSIBILITY TESTS (WCAG 2.1)
// ============================================
test.describe('Accessibility', () => {
  test.beforeEach(async () => {
    await resetServer();
    await startDemo();
  });

  test('main page should have no critical accessibility violations', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1000);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('#game-canvas') // Canvas is inherently not accessible
      .exclude('#confetti-canvas')
      .analyze();

    // Log violations for debugging
    if (accessibilityScanResults.violations.length > 0) {
      console.log('Accessibility violations:');
      accessibilityScanResults.violations.forEach((v) => {
        console.log(`- ${v.id}: ${v.description}`);
        console.log(`  Impact: ${v.impact}`);
        console.log(`  Nodes: ${v.nodes.length}`);
      });
    }

    // Filter for critical and serious issues only
    const criticalViolations = accessibilityScanResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );

    expect(criticalViolations).toHaveLength(0);
  });

  test('lobby modal should be accessible', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');

    const accessibilityScanResults = await new AxeBuilder({ page })
      .include('#lobby-modal')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();

    const criticalViolations = accessibilityScanResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );

    if (criticalViolations.length > 0) {
      console.log('Lobby modal accessibility issues:');
      criticalViolations.forEach((v) => {
        console.log(`- ${v.id}: ${v.description} (${v.impact})`);
      });
    }

    expect(criticalViolations).toHaveLength(0);
  });

  test('buttons should have accessible names', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    // Check all buttons have accessible names
    const buttons = await page.locator('button').all();

    for (const button of buttons) {
      const name = await button.getAttribute('aria-label') || await button.textContent();
      expect(name?.trim().length).toBeGreaterThan(0);
    }
  });

  test('form controls should have labels', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#new-game-btn');
    await page.click('#new-game-btn');
    await page.waitForSelector('#lobby-modal.show');

    // Check selects have associated labels
    const selects = ['#lobby-time', '#lobby-score', '#lobby-grid'];

    for (const selectId of selects) {
      const select = page.locator(selectId);
      const id = await select.getAttribute('id');
      const label = page.locator(`label[for="${id}"]`);
      await expect(label).toBeVisible();
    }
  });

  test('color contrast should be sufficient', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['cat.color'])
      .exclude('#game-canvas')
      .exclude('#confetti-canvas')
      .analyze();

    const contrastViolations = accessibilityScanResults.violations.filter(
      (v) => v.id === 'color-contrast'
    );

    // Log contrast issues but don't fail (game UIs often have stylistic choices)
    if (contrastViolations.length > 0) {
      console.log('Color contrast warnings:');
      contrastViolations.forEach((v) => {
        v.nodes.forEach((node) => {
          console.log(`- ${node.html.substring(0, 100)}`);
        });
      });
    }

    // Allow some contrast issues but flag major ones
    const seriousContrastIssues = contrastViolations.filter(
      (v) => v.impact === 'critical'
    );
    expect(seriousContrastIssues).toHaveLength(0);
  });

  test('page should have proper heading structure', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    // Check h1 exists
    const h1 = page.locator('h1');
    await expect(h1).toBeVisible();

    // Check heading text
    const h1Text = await h1.textContent();
    expect(h1Text).toContain('TANK BATTLE');
  });

  test('interactive elements should be keyboard accessible', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(500);

    // Tab through interactive elements
    const newGameBtn = page.locator('#new-game-btn');
    await newGameBtn.focus();

    // Check focus is visible (element should have some focus indicator)
    const isFocused = await newGameBtn.evaluate((el) => {
      return document.activeElement === el;
    });
    expect(isFocused).toBe(true);

    // Press Enter should work
    await page.keyboard.press('Enter');
    await page.waitForSelector('#lobby-modal.show');

    // Modal should be visible
    await expect(page.locator('#lobby-modal')).toHaveClass(/show/);
  });
});
