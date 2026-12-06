import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Design exploration: five member-home concepts on SAMPLE DATA. No backend involved.
const ids = ['desk', 'clock', 'ledger', 'brief', 'floor'] as const;

test.describe('design lab', () => {
  test('switcher: tabs, URL state, arrow keys and theme', async ({ page }) => {
    await page.goto('/design-lab');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(5);
    await expect(page.getByRole('tab', { name: 'A · Ticket Desk' })).toHaveAttribute('aria-selected', 'true');

    await page.getByRole('tab', { name: 'A · Ticket Desk' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/concept=clock/);
    await expect(page.getByRole('tab', { name: 'B · Session Clock' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(page).toHaveURL(/concept=floor/);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/concept=desk/);

    await page.getByRole('button', { name: /theme/ }).click();
    await expect(page).toHaveURL(/theme=dark/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('A swaps the hero ticket', async ({ page }) => {
    await page.goto('/design-lab?concept=desk');
    await expect(page.getByRole('heading', { level: 2, name: 'EUR/USD' })).toBeVisible();
    await page.getByRole('button', { name: /BTCUSDT/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'BTCUSDT' })).toBeVisible();
  });

  test('B filters calls by session', async ({ page }) => {
    await page.goto('/design-lab?concept=clock');
    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    const all = await rows.count();
    await page.getByRole('radio', { name: 'Asia' }).click();
    await expect(page.getByRole('radio', { name: 'Asia' })).toHaveAttribute('aria-checked', 'true');
    await expect(rows).toHaveCount(1);
    expect(all).toBeGreaterThan(1);
  });

  test('C moves with j/k and opens the jump palette', async ({ page }) => {
    await page.goto('/design-lab?concept=ledger');
    const first = page.getByRole('option').first();
    await first.focus();
    await page.keyboard.press('j');
    await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('option').nth(1)).toBeFocused();
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Jump to' });
    await expect(dialog).toBeVisible();
    await page.getByRole('textbox', { name: 'Search' }).fill('lesson');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Start lesson' })).toBeVisible();
  });

  test('D steps back through days and stops at today', async ({ page }) => {
    await page.goto('/design-lab?concept=brief');
    await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page.getByText('1 day ago')).toBeVisible();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page.getByRole('heading', { name: 'New calls' })).toBeVisible();
    await expect(page.getByText('BTCUSDT').first()).toBeVisible();
  });

  test('E filters the feed and toggles a like', async ({ page }) => {
    await page.goto('/design-lab?concept=floor');
    await page.getByRole('tab', { name: 'Discussions' }).click();
    await expect(page.getByText('Daily call', { exact: true })).toHaveCount(0);
    const like = page.getByRole('button', { name: 'Like' }).first();
    await like.click();
    await expect(page.getByRole('button', { name: 'Liked' }).first()).toHaveAttribute('aria-pressed', 'true');
  });

  for (const id of ids) {
    for (const theme of ['light', 'dark'] as const) {
      test(`axe: ${id} ${theme} has no serious violations`, async ({ page }) => {
        await page.goto(`/design-lab?concept=${id}&theme=${theme}`);
        await page.waitForLoadState('networkidle');
        const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        const bad = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
      });
    }
  }

  test('screenshots at 1440 / 768 / 375, light and dark', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'one matrix is enough');
    test.setTimeout(180_000);
    for (const [w, h] of [[1440, 900], [768, 1024], [375, 812]] as const) {
      await page.setViewportSize({ width: w, height: h });
      for (const id of ids) {
        for (const theme of ['light', 'dark']) {
          await page.goto(`/design-lab?concept=${id}&theme=${theme}`);
          await page.waitForLoadState('networkidle');
          await page.evaluate(() => document.fonts.ready);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(overflow, `${id} ${theme} @${w} horizontal overflow`).toBeLessThanOrEqual(0);
          await page.screenshot({ path: `tests/e2e/screenshots/design-lab/${id}-${w}-${theme}.png`, fullPage: true });
        }
      }
    }
  });
});
