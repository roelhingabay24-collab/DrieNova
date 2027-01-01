import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockSupabase } from './fixtures';

// SYNTHETIC videos, served only to this file.
const video = (id: string, title: string, can_watch = true) => ({
  id, title, description: '', category: 'tutorial', access: 'membership', course_id: null, object_path: null, thumbnail_path: null,
  duration_seconds: 540, publish_at: new Date().toISOString(), expires_at: null, created_at: new Date().toISOString(), can_watch, courses: null,
});
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `output/playwright/home-${name}-${project}.png`, fullPage: true });
const settle = async (page: Page) => { await page.emulateMedia({ reducedMotion: 'reduce' }); };

test('the next lesson leads, with its place, position and one button', async ({ page }, info) => {
  await settle(page);
  await mockSupabase(page, { signedIn: true, member: true });
  await page.route('**/rest/v1/videos?**', (r) => r.fulfill({ json: [video('v0', 'Locked lesson', false), video('v1', 'Reading a liquidity sweep'), video('v2', 'Already watched'), video('v3', 'Position size from the stop'), video('v4', 'Weekly review')] }));
  await page.route('**/rest/v1/video_progress?**', (r) => r.fulfill({ json: [{ video_id: 'v2', position_seconds: 0, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { video_id: 'v3', position_seconds: 200, completed_at: null, updated_at: new Date().toISOString() }] }));
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome back, Ana.' })).toBeVisible();
  await expect(page.getByText('Price Action 101, lesson 2 of 2')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Market structure' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue lesson' })).toHaveAttribute('href', '/courses/price-action-101/lessons/l2');
  await expect(page.getByRole('link', { name: 'Start Risk First' })).toHaveAttribute('href', '/courses/risk-first/lessons/l9');
  // All five were published in the last 24 hours, so all are there with a New tag, locked and watched ones too.
  const fresh = page.getByRole('region', { name: 'New videos' });
  await expect(fresh.getByRole('listitem')).toHaveCount(5);
  await expect(fresh.getByText('New', { exact: true })).toHaveCount(5);
  await expect(page.getByText('Member until').or(page.getByText('Membership ends in'))).toBeVisible();
  await expect(page.getByRole('link', { name: 'Renew' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Play trailer/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Payment to follow up' })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await shot(page, 'member', info.project.name);
});

test('a finished course can be watched again without certificate actions', async ({ page }, info) => {
  await settle(page);
  await mockSupabase(page, { signedIn: true });
  await page.route('**/rest/v1/lesson_progress?**', (r) => r.fulfill({ json: ['l1', 'l2', 'l3'].map((lesson_id) => ({ lesson_id, completed_at: new Date().toISOString(), position_seconds: 0, updated_at: new Date().toISOString() })) }));
  await page.goto('/dashboard');
  await expect(page.getByText('No membership yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Watch again' })).toHaveAttribute('href', '/courses/price-action-101/lessons/l1');
  await shot(page, 'finished', info.project.name);
  const certificates = page.getByRole('button', { name: /certificate/i });
  await expect(certificates).toHaveCount(0);
  await page.route('**/rest/v1/rpc/my_course_access**', (r) => r.fulfill({ json: { has_access: true, via_entitlement: true } }));
  await page.route('**/functions/v1/get-signed-media**', (r) => r.fulfill({ json: { url: '/media/drienova-intro.mp4', mediaType: 'video/mp4', expiresIn: 300 } }));
  await page.goto('/learn');
  await expect(page.getByRole('link', { name: 'Review Price Action 101', exact: true })).toBeVisible();
  await expect(certificates).toHaveCount(0);
  await page.goto('/courses/price-action-101');
  await expect(page.getByRole('link', { name: 'Review course' })).toBeVisible();
  await expect(certificates).toHaveCount(0);
  await page.goto('/courses/price-action-101/lessons/l3');
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  await expect(certificates).toHaveCount(0);
});

test('a member without courses is sent to the catalog; the light theme works', async ({ page }, info) => {
  await settle(page);
  await mockSupabase(page, { signedIn: true });
  await page.route('**/rest/v1/entitlements?**', (r) => r.fulfill({ json: [] }));
  await page.goto('/dashboard');
  await expect(page.getByRole('link', { name: 'Browse courses' })).toHaveAttribute('href', '/courses');
  await expect(page.getByRole('main').getByRole('link', { name: 'See membership' })).toHaveAttribute('href', '/membership');
  await expect(page.getByText('Every course has a free preview lesson.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Play trailer/ })).toBeVisible();
  await shot(page, 'empty', info.project.name);
  await page.unroute('**/rest/v1/entitlements?**');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});
