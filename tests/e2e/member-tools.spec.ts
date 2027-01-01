import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// Questions and answers, the phone navigation, trailers, page numbers and plan sales. SYNTHETIC data, served only here.
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `output/playwright/tools-${name}-${project}.png`, fullPage: true });
const axe = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
const rpc = (name: string) => `**/rest/v1/rpc/${name}`;
const noEntitlements = (page: Page) => page.route('**/rest/v1/entitlements?**', (r) => r.fulfill({ json: [] }));

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

test('phones have Home, Courses, Videos, Q&A and Menu, and Menu leads to the rest', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'The bottom bar is for phones.');
  await mockSupabase(page, { signedIn: true, member: true });
  await page.goto('/dashboard');
  const bar = page.getByRole('navigation', { name: 'Member (mobile)' });
  await expect(bar.getByRole('link')).toHaveText(['Home', 'Courses', 'Videos', 'Q&A', 'Menu']);
  await bar.getByRole('link', { name: 'Menu' }).click();
  const menu = page.getByRole('navigation', { name: 'More pages' });
  await expect(menu.getByRole('link')).toHaveText([/Chart library/, /Membership.*Until/, /Account/, /Help and FAQ/, /Policies/]);
  await axe(page);
  await shot(page, 'menu', info.project.name);
  for (const [name, url] of [['Chart library', /charts$/], ['Membership', /membership$/], ['Account', /account$/], ['Policies', /legal$/]] as const) {
    await page.goto('/menu');
    await menu.getByRole('link', { name }).click();
    await expect(page).toHaveURL(url);
    await expect(bar.locator('[aria-current=page]')).toHaveText('Menu');
  }
  await page.goto('/courses/price-action-101');
  await expect(bar.locator('[aria-current=page]')).toHaveText('Courses');
});

test('a trailer never starts, loads or loops without a tap', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true });
  await noEntitlements(page);
  await page.addInitScript(() => {
    const w = window as unknown as { plays: { tapped: boolean }[] };
    w.plays = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { w.plays.push({ tapped: navigator.userActivation?.isActive ?? false }); return play.call(this); };
  });
  const requests: string[] = [];
  page.on('request', (r) => { if (/\/media\/trailers\/.*\.(mp4|webm)/.test(r.url())) requests.push(r.url()); });
  await page.goto('/dashboard');
  const start = page.getByRole('button', { name: 'Play trailer, 0:15: DrieNova' });
  await expect(start).toBeVisible();
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(1500);
  expect(requests).toEqual([]);
  await expect(page.locator('video, audio')).toHaveCount(0);
  await shot(page, 'home-trailer', info.project.name);
  await start.click();
  const video = page.locator('video');
  await expect(video).toHaveCount(1);
  expect(await video.evaluate((v: HTMLVideoElement) => ({ loop: v.loop, autoplay: v.autoplay, controls: v.controls }))).toEqual({ loop: false, autoplay: false, controls: true });
  expect(await page.evaluate(() => (window as unknown as { plays: unknown[] }).plays)).toEqual([{ tapped: true }]);
  expect(requests.length).toBeGreaterThan(0);
  await video.evaluate((v) => v.dispatchEvent(new Event('ended')));
  await expect(video).toHaveCount(0);
  await expect(start).toBeVisible();
});

test('a course page shows its trailer, Buy and See membership to people without access', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true });
  await noEntitlements(page);
  await page.route('**/rest/v1/trailers?**', (r) => r.fulfill({ json: [{ id: 't', course_id: 'c1000000-0000-4000-8000-000000000001', video_path: '/media/trailers/home.mp4', poster_path: '/media/trailers/home.webp', duration_seconds: 15, enabled: true }] }));
  await page.goto('/courses/price-action-101');
  await expect(page.getByRole('button', { name: 'Play trailer, 0:15: Price Action 101' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buy this course, ₱1,499' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'See membership' })).toHaveAttribute('href', '/membership');
  await expect(page.getByRole('link', { name: /free preview/i })).toBeVisible();
  await axe(page);
  await shot(page, 'course', info.project.name);
  await page.route(rpc('my_course_access'), (r) => r.fulfill({ json: { has_access: true, via_entitlement: true } }));
  await page.goto('/courses/price-action-101');
  await expect(page.getByText('In your library')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Play trailer/ })).toHaveCount(0);
});

test('questions are locked without a membership', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true });
  await page.goto('/questions');
  await expect(page.getByText('Questions are for members', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'See membership' })).toHaveAttribute('href', '/membership');
  await expect(page.getByRole('radio')).toHaveCount(0);
  await shot(page, 'qa-locked', info.project.name);
});

test('a member answers each numbered question and sees the result', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true, member: true });
  const questions = [
    { id: 'q1', question: 'What is a swing high?', options: ['A high with lower highs on both sides', 'The last candle', 'Any green candle'], closes_at: inHours(6.33), choice: 1, correct: 1, why: 'The highs beside it are lower.' },
    { id: 'q2', question: 'What sets your position size?', options: ['How sure you feel', 'The distance to your stop', 'How much you won last time'], closes_at: inHours(6.33), choice: null, correct: null, why: null },
    { id: 'q3', question: 'When is it better to skip a trade?', options: ['When you cannot say where it is wrong', 'Never'], closes_at: inHours(9), choice: null, correct: null, why: null },
  ] as { id: string; choice: number | null; correct: number | null; why: string | null }[];
  const right: Record<string, number> = { q2: 2, q3: 1 };
  await page.route(rpc('qa_today'), (r) => r.fulfill({ json: { locked: false, questions } }));
  await page.route(rpc('answer_question'), (r) => {
    const { p_id, p_choice } = r.request().postDataJSON() as { p_id: string; p_choice: number };
    const result = { choice: p_choice, correct: right[p_id]!, why: 'Your stop shows how much you lose per unit if you are wrong.' };
    Object.assign(questions.find((q) => q.id === p_id)!, result);
    return r.fulfill({ json: result });
  });
  await page.goto('/questions');
  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await expect(page.getByText(/^6 h \d+ min left$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Question 1, right' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send answer' })).toBeDisabled();
  await page.getByText('How sure you feel').click();
  await axe(page);
  await shot(page, 'qa-question', info.project.name);
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByRole('button', { name: 'Question 2, wrong' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Why' })).toBeVisible();
  await expect(page.getByText('Right answer', { exact: true })).toBeVisible();
  await axe(page);
  await shot(page, 'qa-answered', info.project.name);
  await page.getByRole('button', { name: 'Next question' }).click();
  await expect(page.getByText('Question 3 of 3')).toBeVisible();
  await page.getByText('When you cannot say where it is wrong').click();
  await page.getByRole('button', { name: 'Send answer' }).click();
  await page.getByRole('button', { name: 'See your result' }).click();
  await expect(page.getByRole('heading', { name: 'You got 2 of 3 right.' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Your answers' }).getByRole('listitem')).toHaveCount(3);
  await axe(page);
  await shot(page, 'qa-result', info.project.name);
  await page.getByRole('button', { name: /What sets your position size/ }).click();
  await expect(page.getByText('Your answer', { exact: true })).toBeVisible();
});

test('long lists have page numbers, and the page is kept in the address', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  await mockSupabase(page, { signedIn: true, member: true });
  const videos = Array.from({ length: 46 }, (_, i) => ({
    id: `v${i + 1}`, title: `Video ${i + 1}`, description: '', category: 'tutorial', access: 'membership', course_id: null, object_path: null, thumbnail_path: null,
    duration_seconds: 540, publish_at: inHours(i < 2 ? -3 : -30 - i), expires_at: null, created_at: inHours(-30), can_watch: i % 5 !== 4, courses: null,
  }));
  await page.route('**/rest/v1/videos?**', (r) => r.fulfill({ json: videos }));
  await page.goto('/videos');
  const list = page.getByRole('list', { name: 'Videos', exact: true });
  const pages = page.getByRole('navigation', { name: 'Video pages' });
  await expect(list.getByRole('listitem')).toHaveCount(mobile ? 6 : 12);
  await expect(list.getByText('New', { exact: true })).toHaveCount(2);
  await expect(pages.getByText(mobile ? '1 to 6 of 46 videos' : '1 to 12 of 46 videos')).toBeVisible();
  await axe(page);
  await shot(page, 'videos', info.project.name);
  await pages.getByRole('button', { name: 'Page 3', exact: true }).click();
  await expect(page).toHaveURL(/page=3/);
  await expect(list.getByText(mobile ? 'Video 13' : 'Video 25', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(list.getByText('Video 1', { exact: true })).toBeVisible();
  await pages.getByRole('button', { name: 'Page 3', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search videos' }).fill('Video 46');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(page).not.toHaveURL(/page=/);
  if (!mobile) {
    await page.getByRole('searchbox', { name: 'Search videos' }).fill('');
    await pages.getByLabel('Per page').selectOption('24');
    await expect(list.getByRole('listitem')).toHaveCount(24);
  }
});

test('courses are one tab with my courses and all courses', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true, member: true });
  const many = Array.from({ length: 16 }, (_, i) => ({ id: `c${i}`, slug: `course-${i + 1}`, title: `Course ${i + 1}`, summary: 'A course.', description: '', price_minor: 149900, currency: 'PHP', status: 'published', thumbnail_path: null, published_at: inHours(-30 - i), chapters: [{ id: `ch${i}`, lessons: [{ id: `l${i}`, duration_seconds: 5040, is_preview: true, status: 'published' }] }] }));
  await page.route('**/rest/v1/courses?**', (r) => r.fulfill({ json: many }));
  await page.goto('/learn');
  const tabs = page.getByRole('navigation', { name: 'Course lists' });
  await expect(tabs.locator('[aria-current=page]')).toHaveText('My courses');
  await expect(page.getByRole('list', { name: 'Your courses' }).getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Resume Price Action 101' })).toBeVisible();
  await axe(page);
  await shot(page, 'my-courses', info.project.name);
  await tabs.getByRole('link', { name: 'All courses' }).click();
  await expect(page.getByRole('list', { name: 'Courses', exact: true }).getByRole('listitem')).toHaveCount(6);
  await expect(page.getByText('1 to 6 of 16 courses')).toBeVisible();
  await axe(page);
  await shot(page, 'all-courses', info.project.name);
});

test('without courses or a membership, Courses opens on all courses', async ({ page }) => {
  await mockSupabase(page, { signedIn: true });
  await noEntitlements(page);
  await page.goto('/learn');
  await expect(page).toHaveURL(/\/courses$/);
  await page.getByRole('navigation', { name: 'Course lists' }).getByRole('link', { name: 'My courses' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByText('No courses yet')).toBeVisible();
});

test('a plan on sale shows both prices and when the sale ends', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true });
  await page.route(rpc('plan_offers'), (r) => r.fulfill({ json: [{ plan_id: 'p1', total_minor: 39900, label: 'Sale', ends_at: '2099-01-15T15:59:00Z' }] }));
  await page.goto('/membership');
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Monthly membership' }) });
  await expect(card.locator('s')).toContainText('₱499');
  await expect(card.getByRole('button', { name: 'Join for ₱399' })).toBeVisible();
  await expect(card.getByText(/^Sale ends Jan 15, 2099/)).toBeVisible();
  await axe(page);
  await shot(page, 'sale', info.project.name);
  // Ended, or the server cannot say: the normal price.
  await page.route(rpc('plan_offers'), (r) => r.fulfill({ status: 404, json: { code: 'PGRST202', message: 'not found' } }));
  await page.reload();
  await expect(card.getByRole('button', { name: 'Join for ₱499' })).toBeVisible();
  await expect(card.getByText(/Sale ends/)).toHaveCount(0);
});

test.describe('staff', () => {
  const staff = { signedIn: true, admin: true, aal: 'aal2' } as const;

  test('an admin sets and ends a plan sale in Philippine time', async ({ page }, info) => {
    await mockSupabase(page, staff);
    const calls: [string, unknown][] = [];
    let sale: unknown[] = [];
    await page.route('**/rest/v1/promotions?**', (r) => r.fulfill({ json: sale }));
    await page.route('**/rest/v1/rpc/admin_*_plan_sale', (r) => {
      const name = new URL(r.request().url()).pathname.split('/').pop()!;
      calls.push([name, r.request().postDataJSON()]);
      sale = name === 'admin_set_plan_sale' ? [{ scope_product_id: 'p1', discount_value: 10000, starts_at: null, ends_at: '2099-01-15T15:59:00Z' }] : [];
      return r.fulfill({ json: null });
    });
    await page.goto('/admin/plans');
    await page.getByRole('button', { name: 'Edit Monthly membership' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: /^Sale price/ }).check();
    await dialog.getByLabel(/^Sale price \(PHP\)/).fill('499');
    await dialog.getByLabel(/^Ends/).fill('2099-01-15T23:59');
    await dialog.getByRole('button', { name: 'Save plan' }).click();
    await expect(dialog.getByText(/must be lower than the normal price/)).toBeVisible();
    expect(calls).toEqual([]);
    await dialog.getByLabel(/^Sale price \(PHP\)/).fill('399');
    await shot(page, 'sale-form', info.project.name);
    await dialog.getByRole('button', { name: 'Save plan' }).click();
    await expect(page.getByText(/^Sale ends Jan 15, 2099/)).toBeVisible();
    expect(calls).toEqual([['admin_set_plan_sale', { p_plan_id: 'p1', p_sale_price_minor: 39900, p_starts_at: null, p_ends_at: '2099-01-15T15:59:00.000Z' }]]);
    await page.getByRole('button', { name: 'Edit Monthly membership' }).click();
    await expect(dialog.getByLabel(/^Ends/)).toHaveValue('2099-01-15T23:59');
    await dialog.getByRole('button', { name: 'End sale now' }).click();
    await page.getByRole('button', { name: 'End sale', exact: true }).click();
    await expect(page.getByText(/^Sale ends/)).toHaveCount(0);
    expect(calls[1]).toEqual(['admin_end_plan_sale', { p_plan_id: 'p1' }]);
  });

  test('an admin posts numbered questions one after another', async ({ page }, info) => {
    await mockSupabase(page, staff);
    const rows = [{ id: 'q1', question: 'What is a swing high?', options: ['A', 'B'], correct: 1, why: '', posted_at: inHours(-18), answers: 26, right_answers: 23, total: 1 }];
    const saved: unknown[] = [];
    await page.route(rpc('admin_questions'), (r) => r.fulfill({ json: r.request().postDataJSON().p_open ? rows.map((q) => ({ ...q, total: rows.length })) : [{ ...rows[0], id: 'old', question: 'What does a stop protect?', posted_at: inHours(-40) }] }));
    await page.route(rpc('admin_save_question'), (r) => {
      const body = r.request().postDataJSON();
      saved.push(body);
      rows.push({ ...rows[0]!, id: `q${rows.length + 1}`, question: body.p_question, posted_at: inHours(0), answers: 0, right_answers: 0 });
      return r.fulfill({ json: 'new' });
    });
    await page.goto('/admin/questions');
    await expect(page.getByRole('heading', { name: 'Open now, 1 question' })).toBeVisible();
    await expect(page.getByText('88%').first()).toBeVisible();
    await page.getByLabel(/^Question/).fill('When do you move your stop?');
    await page.getByLabel('Answer 1', { exact: true }).fill('Only by the plan you wrote');
    await page.getByLabel('Answer 2', { exact: true }).fill('When you feel nervous');
    await page.getByRole('button', { name: 'Post and add another' }).click();
    await expect(page.getByText('Mark the right answer.')).toBeVisible();
    await page.getByRole('radio', { name: 'Answer 1 is right' }).check();
    await axe(page);
    await shot(page, 'admin-questions', info.project.name);
    await page.getByRole('button', { name: 'Post and add another' }).click();
    await expect(page.getByRole('button', { name: 'Post question 3' })).toBeVisible();
    await expect(page.getByLabel(/^Question/)).toBeFocused();
    expect(saved).toEqual([{ p_id: null, p_question: 'When do you move your stop?', p_options: ['Only by the plan you wrote', 'When you feel nervous'], p_correct: 1, p_why: '' }]);
    await expect(page.getByRole('button', { name: 'Post again: What does a stop protect?' })).toBeVisible();
  });

  test('an admin manages the home trailer and course trailers', async ({ page }, info) => {
    await mockSupabase(page, staff);
    const writes: unknown[] = [];
    await page.route('**/rest/v1/trailers?**', (r) => {
      if (r.request().method() === 'GET') return r.fallback();
      writes.push([r.request().method(), r.request().postDataJSON()]);
      return r.fulfill({ json: { id: 'tr1' } });
    });
    await page.goto('/admin/trailers');
    await expect(page.getByText('DrieNova trailer, 15 seconds')).toBeVisible();
    await expect(page.locator('video')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add trailer: Risk First' })).toBeVisible();
    await axe(page);
    await shot(page, 'admin-trailers', info.project.name);
    await page.getByRole('checkbox', { name: 'Show on Home' }).click();
    await expect.poll(() => writes).toEqual([['PATCH', { enabled: false }]]);
    await page.getByLabel('Video file: Risk First').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await expect(page.getByText('Choose an MP4 or WebM video.')).toBeVisible();
    // The real trailer file: uploaded with a still picture, then saved for the course.
    const uploads: string[] = [];
    await page.route('**/storage/v1/object/trailers/**', (r) => { uploads.push(new URL(r.request().url()).pathname.split('/').pop()!.split('.').pop()!); return r.fulfill({ json: { Key: 'k' } }); });
    await page.getByLabel('Video file: Risk First').setInputFiles('apps/web/public/media/trailers/home.mp4');
    await expect.poll(() => writes.length, { timeout: 15_000 }).toBe(2);
    expect(uploads).toEqual(['mp4', 'webp']);
    expect(writes[1]).toEqual(['POST', { course_id: 'c1000000-0000-4000-8000-000000000002', video_path: expect.stringMatching(/^files\/.+\.mp4$/), poster_path: expect.stringMatching(/^files\/.+\.webp$/), duration_seconds: 15 }]);
  });
});
