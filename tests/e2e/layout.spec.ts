import { expect, test, type Page } from '@playwright/test';
import { mockSupabase, type Scenario } from './fixtures';

// Nothing scrolls sideways. body has overflow-x: clip as a safety net, which would also hide real overflow,
// so the check turns it off and measures what the page actually lays out.
async function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    document.body.style.overflowX = 'visible';
    const doc = document.documentElement;
    const extra = doc.scrollWidth - doc.clientWidth;
    const culprits = extra <= 0 ? [] : [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1)
      .slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
    document.body.style.overflowX = '';
    return { extra, culprits };
  });
}

const groups: { name: string; scenario: Scenario; paths: string[] }[] = [
  { name: 'public', scenario: {}, paths: ['/', '/courses', '/courses/price-action-101', '/pricing', '/login', '/auth/callback', '/legal/payments'] },
  { name: 'member', scenario: { signedIn: true, member: true }, paths: ['/dashboard', '/learn', '/charts', '/videos', '/questions', '/menu', '/courses', '/courses/price-action-101', '/membership', '/account'] },
  { name: 'admin', scenario: { signedIn: true, admin: true, aal: 'aal2' }, paths: ['/admin', '/admin/trades', '/admin/charts', '/admin/payments', '/admin/members', '/admin/invitations', '/admin/account', '/admin/trailers', '/admin/questions', '/admin/plans'] },
];

// One test per page, so a slow page can't use up the time budget of the others.
for (const g of groups) {
  for (const path of g.paths) {
    test(`no page scrolls sideways: ${g.name} ${path}`, async ({ page }) => {
      await mockSupabase(page, g.scenario);
      await page.goto(path);
      await expect(page.locator('main').first()).toBeVisible();
      await page.waitForLoadState('load');
      await page.waitForTimeout(300); // let lazy route content settle
      expect(await sidewaysOverflow(page)).toEqual({ extra: 0, culprits: [] });
    });
  }
}
