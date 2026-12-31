import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// SYNTHETIC TEST DATA: a sample course and file names.
const ID = 'c5000000-0000-4000-8000-000000000001';
const lesson = (id: string, title: string, n: number, extra = {}) => ({ id, chapter_id: 'x', title, summary: '', sort_order: n, is_preview: false, duration_seconds: 120, status: 'published',
  lesson_assets: { bucket: 'course-media', object_path: `courses/${ID}/${id}/a.mp4`, videos: null }, ...extra });
const intro = { id: 'ch0', course_id: ID, title: 'Introduction', sort_order: 0, is_intro: true, lessons: [lesson('l0', 'What this course is about', 1, { is_preview: true })] };
const chapters = [
  { id: 'ch1', course_id: ID, title: 'Foundations', sort_order: 1, is_intro: false, lessons: [lesson('l1', 'Reading a candle', 1), lesson('l2', 'Support and resistance', 2, { lesson_assets: null, status: 'draft' })] },
  { id: 'ch2', course_id: ID, title: 'Practice', sort_order: 2, is_intro: false, lessons: [lesson('l3', 'Reviewing a chart', 1)] },
];
const course = (withIntro: boolean) => ({ id: ID, slug: 'price-action-101', title: 'Price Action 101', summary: 'Read price charts.', description: '', price_minor: 149900, currency: 'PHP', status: 'published', thumbnail_path: null, published_at: '2026-12-01T00:00:00Z',
  chapters: [...chapters, ...(withIntro ? [intro] : [])] });

async function editor(page: Page, withIntro = false) {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  await page.route('**/rest/v1/courses?**', (r) => r.fulfill({ json: course(withIntro) }));
  await page.route('**/rest/v1/videos?**', (r) => r.fulfill({ json: [{ id: 'v1', title: 'Welcome to price action', duration_seconds: 185 }, { id: 'v2', title: 'Using stop losses', duration_seconds: 420 }] }));
  await page.goto(`/admin/courses/${ID}`);
  await expect(page.getByRole('heading', { name: 'Introduction video' })).toBeVisible();
}
const shot = async (page: Page, name: string, project: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `output/courses/${name}-${project}.png`, fullPage: true });
};
/** Answers one RPC and returns what the page sent to it. */
async function capture(page: Page, rpc: string, reply: { status: number; json?: unknown } = { status: 200, json: null }) {
  const calls: Record<string, unknown>[] = [];
  await page.route(`**/rest/v1/rpc/${rpc}`, (r) => { calls.push(r.request().postDataJSON() as Record<string, unknown>); return r.fulfill(reply); });
  return calls;
}
const clip = { name: '01_what-is-risk.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a real video') };

test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); });

test('an introduction is uploaded inside the course editor', async ({ page }, info) => {
  await editor(page);
  const calls = await capture(page, 'admin_add_course_video');
  const uploads: string[] = [];
  await page.route('**/storage/v1/object/course-media/**', (r) => { uploads.push(new URL(r.request().url()).pathname.split('/course-media/')[1]!); return r.fulfill({ json: { Key: 'x', Id: 'y' } }); });
  await shot(page, 'editor-no-intro', info.project.name);
  await page.getByRole('button', { name: 'Add introduction video' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add introduction video' });
  await dialog.getByRole('button', { name: 'Add video' }).click();
  await expect(dialog.getByText('Choose the video file.')).toBeVisible();
  expect(uploads).toEqual([]);
  await dialog.locator('input[type=file]').setInputFiles(clip);
  await expect(dialog.getByRole('textbox', { name: /^Title/ })).toHaveValue('What is risk', { timeout: 15_000 });
  await expect(dialog.getByText('Write a title.')).toBeHidden();
  await shot(page, 'add-intro', info.project.name);
  await dialog.getByRole('button', { name: 'Add video' }).click();
  await expect(dialog).toBeHidden();
  expect(calls[0]).toMatchObject({ p_course_id: ID, p_chapter_id: null, p_title: 'What is risk', p_preview: true, p_status: 'published', p_media_type: 'video/mp4' });
  expect(calls[0]!.p_object_path).toBe(uploads[0]);
  expect(uploads[0]).toContain(`courses/${ID}/${String(calls[0]!.p_lesson_id)}/`);
});

test('a library video is attached to a chapter', async ({ page }, info) => {
  await editor(page, true);
  const calls = await capture(page, 'admin_add_course_video');
  await page.getByRole('button', { name: 'Add video to Foundations' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add video' });
  await dialog.getByRole('radio', { name: 'Use one from the Video Library' }).check();
  await dialog.getByRole('radio', { name: /Using stop losses/ }).check();
  await expect(dialog.getByRole('textbox', { name: /^Title/ })).toHaveValue('Using stop losses');
  await shot(page, 'add-from-library', info.project.name);
  await dialog.getByRole('button', { name: 'Add video' }).click();
  await expect(dialog).toBeHidden();
  expect(calls[0]).toMatchObject({ p_chapter_id: 'ch1', p_video_id: 'v2', p_preview: false, p_duration_seconds: 420 });
  expect(calls[0]).not.toHaveProperty('p_object_path');
});

test('the introduction shows first and has no move buttons; other videos move, also between chapters', async ({ page }, info) => {
  await editor(page, true);
  await shot(page, 'editor', info.project.name);
  await expect(page.getByRole('button', { name: 'Add introduction video' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move What this course is about down' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move Reading a candle up' })).toHaveAttribute('aria-disabled', 'true');
  const calls = await capture(page, 'admin_order_course');
  await page.getByRole('button', { name: 'Move Support and resistance down' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toEqual({ p_course_id: ID, p_outline: [{ id: 'ch1', lessons: ['l1'] }, { id: 'ch2', lessons: ['l2', 'l3'] }] });
  await expect(page.getByText('Order saved')).toBeVisible();
});

test('the sequence previews one signed lesson and moves it to the selected position', async ({ page }) => {
  await editor(page, true);
  const media = await captureMedia(page);
  const sequence = page.getByRole('list', { name: 'Course sequence' });
  await expect(sequence.getByRole('listitem')).toHaveCount(4);
  await expect(sequence.getByRole('listitem').first()).toContainText('Pinned');
  await expect(sequence.getByRole('listitem').first().getByRole('combobox')).toHaveCount(0);
  await expect(sequence.getByRole('button', { name: /Support and resistance/ })).toBeDisabled();
  expect(media).toEqual([]);
  await sequence.getByRole('button', { name: /Preview 2 .*Reading a candle/ }).press('Enter');
  const preview = page.getByRole('dialog', { name: 'Reading a candle' });
  await expect.poll(() => preview.locator('video').evaluate((v) => (v as HTMLVideoElement).readyState)).toBeGreaterThan(1);
  expect(media).toEqual([{ kind: 'lesson', id: 'l1' }]);
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  const calls = await capture(page, 'admin_order_course');
  const updated = course(true);
  updated.chapters = [intro, { ...chapters[0]!, lessons: [chapters[0]!.lessons[1]!] },
    { ...chapters[1]!, lessons: [chapters[1]!.lessons[0]!, { ...chapters[0]!.lessons[0]!, sort_order: 2 }] }];
  await page.route('**/rest/v1/courses?**', (r) => r.fulfill({ json: updated }));
  await sequence.getByRole('combobox', { name: 'Position of Reading a candle' }).selectOption('l3');
  await expect(sequence.getByRole('button', { name: /Preview 4 .*Reading a candle/ })).toBeVisible();
  expect(calls).toEqual([{ p_course_id: ID, p_outline: [{ id: 'ch1', lessons: ['l2'] }, { id: 'ch2', lessons: ['l3', 'l1'] }] }]);
});

async function captureMedia(page: Page) {
  const media: unknown[] = [];
  await page.route('**/functions/v1/get-signed-media**', (route) => {
    media.push(route.request().postDataJSON());
    return route.fulfill({ json: { url: '/media/drienova-intro.mp4', mediaType: 'video/mp4', expiresIn: 300 } });
  });
  return media;
}

test('a refused order is explained', async ({ page }) => {
  await editor(page, true);
  await capture(page, 'admin_order_course', { status: 400, json: { code: 'P0001', message: 'outline_changed' } });
  await page.getByRole('button', { name: 'Move chapter Practice up' }).click();
  await expect(page.getByText('The course changed since you opened this page')).toBeVisible();
});

test('adding a video keeps unsaved course details', async ({ page }) => {
  await editor(page, true);
  await capture(page, 'admin_order_course');
  const title = page.getByRole('textbox', { name: /^Title/ }).first();
  await title.fill('A better title');
  await page.getByRole('button', { name: 'Move Reviewing a chart up' }).click();
  await expect(page.getByText('Order saved')).toBeVisible();
  await expect(title).toHaveValue('A better title');
});

test('an existing lesson switches to a library video and its old file is cleared', async ({ page }) => {
  await editor(page, true);
  let saved: unknown;
  let removed: unknown;
  await page.route('**/rest/v1/lesson_assets?**', (r) => { saved = r.request().postDataJSON(); return r.fulfill({ status: 201 }); });
  await page.route('**/rest/v1/lessons?**', (r) => r.fulfill({ status: 204 }));
  await page.route('**/storage/v1/object/course-media', (r) => { removed = r.request().postDataJSON(); return r.fulfill({ json: [] }); });
  await page.locator('summary', { hasText: 'Reading a candle' }).click();
  await page.getByRole('button', { name: 'Use library video' }).filter({ visible: true }).click();
  await page.getByRole('radio', { name: /Welcome to price action/ }).check();
  await page.getByRole('button', { name: 'Use this video' }).click();
  await expect(page.getByText('The lesson now uses the library video.')).toBeVisible();
  expect(saved).toMatchObject({ lesson_id: 'l1', video_id: 'v1', object_path: null });
  expect(removed).toEqual({ prefixes: [`courses/${ID}/l1/a.mp4`] });
});

/** Records every write to one table and answers as if a row matched. */
async function writes(page: Page, table: string, reply: object = { json: [{ id: 'x' }] }) {
  const calls: { method: string; id: string | null; body: unknown }[] = [];
  await page.route(`**/rest/v1/${table}?**`, (r) => {
    const request = r.request();
    if (request.method() === 'GET') return r.fallback();
    calls.push({ method: request.method(), id: new URL(request.url()).searchParams.get('id'), body: request.postDataJSON() });
    return r.fulfill(reply);
  });
  return calls;
}
async function removedFiles(page: Page) {
  const files: string[] = [];
  await page.route('**/storage/v1/object/course-media', (r) => { files.push(...(r.request().postDataJSON() as { prefixes: string[] }).prefixes); return r.fulfill({ json: [] }); });
  return files;
}

test('a chapter is renamed in place', async ({ page }, info) => {
  await editor(page, true);
  const calls = await writes(page, 'chapters');
  const rename = page.getByRole('button', { name: 'Rename chapter Foundations' });
  const name = page.getByRole('textbox', { name: /^Chapter name/ });
  await rename.click();
  await expect(name).toBeFocused();
  await name.fill('Something else');
  await name.press('Escape');
  await expect(rename).toBeFocused();
  await rename.click();
  await expect(name).toHaveValue('Foundations');
  await name.fill('   ');
  await name.press('Enter');
  await expect(page.getByText('Write a chapter name.')).toBeVisible();
  expect(calls).toEqual([]);
  await shot(page, 'rename-chapter', info.project.name);
  await name.fill(' Reading charts ');
  await name.press('Enter');
  await expect(page.getByText('Chapter renamed')).toBeVisible();
  expect(calls).toEqual([{ method: 'PATCH', id: 'eq.ch1', body: { title: 'Reading charts' } }]);
});

test('a chapter is deleted with its lessons and their files, after asking', async ({ page }, info) => {
  await editor(page, true);
  const calls = await writes(page, 'chapters');
  const files = await removedFiles(page);
  await page.getByRole('button', { name: 'Delete chapter Foundations' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete “Foundations”?' });
  await expect(dialog).toContainText('its 2 lessons');
  await page.screenshot({ path: `output/courses/delete-chapter-${info.project.name}.png` });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Delete chapter Foundations' }).click();
  await dialog.getByRole('button', { name: 'Delete chapter and 2 lessons' }).click();
  await expect(page.getByText('Chapter deleted')).toBeVisible();
  expect(calls).toEqual([{ method: 'DELETE', id: 'eq.ch1', body: null }]);
  expect(files).toEqual([`courses/${ID}/l1/a.mp4`]);
});

test('a lesson is deleted; the introduction goes with its chapter', async ({ page }, info) => {
  await editor(page, true);
  const lessonCalls = await writes(page, 'lessons');
  const chapterCalls = await writes(page, 'chapters');
  const files = await removedFiles(page);
  await page.locator('summary', { hasText: 'Reading a candle' }).click();
  const remove = page.getByRole('button', { name: 'Delete lesson' }).filter({ visible: true });
  await remove.scrollIntoViewIfNeeded();
  await shot(page, 'lesson-open', info.project.name);
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete lesson' }).click();
  await expect(page.getByText('Lesson deleted')).toBeVisible();
  expect(lessonCalls).toEqual([{ method: 'DELETE', id: 'eq.l1', body: null }]);
  expect(files).toEqual([`courses/${ID}/l1/a.mp4`]);
  await page.locator('summary', { hasText: 'Reading a candle' }).click();
  await page.locator('summary', { hasText: 'What this course is about' }).click();
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete lesson' }).click();
  await expect.poll(() => chapterCalls).toEqual([{ method: 'DELETE', id: 'eq.ch0', body: null }]);
  expect(lessonCalls).toHaveLength(1);
});

test('a delete the database refuses keeps the files', async ({ page }) => {
  await editor(page, true);
  await writes(page, 'chapters', { json: [] });
  const files = await removedFiles(page);
  await page.getByRole('button', { name: 'Delete chapter Practice' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete chapter and 1 lesson' }).click();
  await expect(page.getByText(/Nothing was deleted/)).toBeVisible();
  expect(files).toEqual([]);
});

test('visitors see the introduction first', async ({ page }, info) => {
  await mockSupabase(page);
  await page.route('**/rest/v1/courses?**', (r) => r.fulfill({ json: course(true) }));
  await page.goto('/courses/price-action-101');
  await expect(page.getByRole('list', { name: 'Course benefits' }).getByRole('listitem')).toHaveText([
    'Video lessons with Q&A included',
  ]);
  await expect(page.getByRole('button', { name: /Q&A|questions and answers/i })).toHaveCount(0);
  await expect(page.getByText(/certificat/i)).toHaveCount(0);
  await expect(page.getByText('New videos every day')).toHaveCount(0);
  await expect(page.locator('summary').first()).toContainText('Introduction');
  await expect(page.getByRole('link', { name: 'Watch the introduction' })).toHaveAttribute('href', /\/lessons\/l0$/);
  await expect(page.getByText('Reading a candle')).toBeVisible();
  await shot(page, 'course-page', info.project.name);
});
