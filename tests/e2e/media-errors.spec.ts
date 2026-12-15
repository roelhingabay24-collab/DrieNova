import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// SYNTHETIC published membership video the member may watch.
const video = {
  id: 'v1', title: 'ICT Macro', description: '', category: 'tutorial', access: 'membership', course_id: null,
  object_path: 'videos/v1.mp4', thumbnail_path: null, duration_seconds: 480, publish_at: null, expires_at: null,
  created_at: '2026-12-14T00:00:00Z', can_watch: true, courses: null,
};

async function openVideo(page: Page, media: Parameters<Page['route']>[1]) {
  await mockSupabase(page, { signedIn: true, member: true });
  await page.route('https://fixture.supabase.test/rest/v1/videos**', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().headers()['accept']?.includes('vnd.pgrst.object') ? video : [video]) }));
  await page.route('https://fixture.supabase.test/functions/v1/get-signed-media**', media);
  await page.goto('/videos/v1');
}

test('a media function that is not deployed says so instead of "Something went wrong"', async ({ page }) => {
  // What hosted Supabase returns for a function that was never deployed (seen live on 2026-12-15).
  await openVideo(page, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }) }));
  await expect(page.getByText('The video could not be loaded')).toBeVisible();
  await expect(page.getByText('This feature is not set up on the server yet. Please contact support.')).toBeVisible();
  await expect(page.getByText('Something went wrong. Try again.')).toHaveCount(0);
});

test('a media function the browser cannot reach explains the connection problem', async ({ page }) => {
  await openVideo(page, (r) => r.abort('failed'));
  await expect(page.getByText('The server could not be reached. Check your connection and try again.')).toBeVisible();
});

test('the function’s own messages still reach the member', async ({ page }) => {
  await openVideo(page, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'media_missing', message: 'This media file is not available yet.' }) }));
  await expect(page.getByText('This media file is not available yet.')).toBeVisible();
});
