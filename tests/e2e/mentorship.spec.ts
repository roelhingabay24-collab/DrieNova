import { expect, test, type Page } from '@playwright/test';
import { mockSupabase, USER_ID } from './fixtures';

// SYNTHETIC TEST DATA: sample sessions, members and payments.
const staff = { signedIn: true, admin: true, aal: 'aal2' } as const;
const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const sid = (n: number) => `a7000000-0000-4000-8000-00000000000${n}`;
const LINK = 'https://meet.google.com/abc-samp-one';
const session = (n: number, topic: string, start: number, extra = {}) => ({ id: sid(n), topic, description: '', price_minor: 50000, starts_at: at(start), ends_at: at(start + 0.8), seats_left: 4, ...extra });
const rows = [session(1, 'Reading price charts', 72), session(2, 'Risk and position size', 96, { seats_left: 0 }), session(3, 'Reviewing past trades', 120, { price_minor: 80000 })];
const booking = (status: string, start: number, proofs: string[] = []) => ({
  id: 'bk1', status, moves: 0, free_move: false, order_id: 'o-m1',
  mentorship_sessions: { id: sid(9), topic: 'Building a trading plan', starts_at: at(start), ends_at: at(start + 1), cancel_reason: status === 'credit' ? 'Mentor is ill' : null },
  orders: { total_minor: 50000, status: status === 'held' ? 'pending' : 'paid', expires_at: at(10), payment_submissions: proofs.map((s) => ({ status: s, created_at: at(-1) })) },
});

async function member(page: Page, opts: { on?: boolean; bookings?: unknown[]; request?: unknown } = {}) {
  await mockSupabase(page, { signedIn: true, member: true });
  await page.route('**/rest/v1/rpc/mentorship_available', (r) => r.fulfill({ json: opts.on ?? true }));
  await page.route('**/rest/v1/rpc/list_mentorship_sessions', (r) => r.fulfill({ json: rows }));
  await page.route('**/rest/v1/mentorship_bookings?**', (r) => r.fulfill({ json: opts.bookings ?? [] }));
  await page.route('**/rest/v1/mentorship_requests?**', (r) => r.fulfill({ json: opts.request ? [opts.request] : [] }));
}
const shot = async (page: Page, name: string, project: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `output/mentorship/${name}-${project}.png` });
};

test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); });

test('mentorship is hidden while it is off', async ({ page }) => {
  await member(page, { on: false });
  await page.goto('/mentorship');
  await expect(page.getByText('Group mentorship is not open right now')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Mentor/ })).toHaveCount(0);
});

test('a member reserves a seat and goes to payment', async ({ page }, info) => {
  await member(page);
  await page.route('**/rest/v1/rpc/book_mentorship', (r) => {
    expect(r.request().postDataJSON()).toEqual({ p_session_id: sid(1) });
    return r.fulfill({ json: 'o-m1' });
  });
  await page.route('**/rest/v1/orders?**', (r) => r.fulfill({ json: {
    id: 'o-m1', status: 'pending', provider: 'manual', total_minor: 50000, currency: 'PHP', expires_at: at(12), created_at: at(0),
    order_items: [{ title_snapshot: 'Group mentorship: Reading price charts', product_kind: 'mentorship', duration_days: null }] } }));
  // Phones list Mentorship under Menu (ADR 0020); the computer sidebar lists it directly.
  const phone = info.project.name === 'mobile';
  await page.goto(phone ? '/menu' : '/mentorship');
  const link = page.getByRole('link', { name: /^Mentor/ }).filter({ visible: true });
  await expect(link).toHaveCount(1);
  if (phone) await link.click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Risk and position size' })).toContainText('Full');
  await expect(page.getByRole('button', { name: /Risk and position size/ })).toHaveCount(0);
  await shot(page, 'member-sessions', info.project.name);
  await page.getByRole('button', { name: /^Reserve a seat: Reading price charts/ }).click();
  await expect(page).toHaveURL(/\/checkout\/o-m1$/);
  await expect(page.getByText('Complete your mentorship payment')).toBeVisible();
  await expect(page.getByText('Seat confirmed')).toBeVisible();
});

test('the meeting link appears only near the start of a confirmed session', async ({ page }, info) => {
  let asked = 0;
  await member(page, { bookings: [booking('confirmed', 48)] });
  await page.route('**/rest/v1/rpc/mentorship_link', (r) => { asked++; return r.fulfill({ json: LINK }); });
  await page.goto('/mentorship');
  await expect(page.getByText('appears here 15 minutes before')).toBeVisible();
  expect(asked).toBe(0);
  await page.unroute('**/rest/v1/mentorship_bookings?**');
  await page.route('**/rest/v1/mentorship_bookings?**', (r) => r.fulfill({ json: [booking('confirmed', 0.1)] }));
  await page.reload();
  await expect(page.getByRole('link', { name: 'Join the call' })).toHaveAttribute('href', LINK);
  await shot(page, 'member-join', info.project.name);
});

test('a paid member moves to a session that does not cost more', async ({ page }) => {
  await member(page, { bookings: [booking('confirmed', 48)] });
  let sent: unknown;
  await page.route('**/rest/v1/rpc/move_mentorship_booking', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ status: 204 }); });
  await page.goto('/mentorship');
  await page.getByRole('button', { name: 'I can’t attend, move me' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Reviewing past trades' })).toContainText('Costs more');
  await page.getByRole('button', { name: /^Move here: Reading/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move here' }).click();
  await expect.poll(() => sent).toEqual({ p_booking_id: 'bk1', p_session_id: sid(1) });
});

test('after a cancellation the member sees why and can choose any session', async ({ page }) => {
  await member(page, { bookings: [booking('credit', 48)] });
  await page.goto('/mentorship');
  await expect(page.getByText('Mentor is ill')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Move here: Reviewing past trades/ })).toBeVisible();
});

test('a member asks for a session, and a full session is explained', async ({ page }) => {
  await member(page);
  let sent: Record<string, unknown> | undefined;
  await page.route('**/rest/v1/rpc/request_mentorship', (r) => { sent = r.request().postDataJSON() as Record<string, unknown>; return r.fulfill({ json: 'r1' }); });
  await page.route('**/rest/v1/rpc/book_mentorship', (r) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'session_full' } }));
  await page.goto('/mentorship');
  await page.getByRole('button', { name: /^Reserve a seat: Reading/ }).click();
  await expect(page.getByRole('alert')).toContainText('now full');
  await page.getByRole('button', { name: 'Request another topic or time' }).click();
  await page.getByRole('textbox', { name: /^Topic/ }).fill('Candlestick basics');
  const day = at(24 * 20).slice(0, 10);
  await page.getByLabel(/^Day/).fill(day);
  await page.getByLabel(/^Start time/).fill('20:00');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect.poll(() => sent).toEqual({ p_topic: 'Candlestick basics', p_starts_at: `${day}T12:00:00.000Z`, p_note: '' });
});

async function admin(page: Page, on = false) {
  await mockSupabase(page, staff);
  const open = [{ ...session(1, 'Reading price charts', 72), seats: 10, status: 'open', cancel_reason: null, meeting_url: null, seats_taken: 6, paid: 5, to_check: 1 }];
  await page.route('**/rest/v1/rpc/admin_mentorship_sessions', (r) => r.fulfill({ json: (r.request().postDataJSON() as { p_past: boolean }).p_past ? [] : open }));
  await page.route('**/rest/v1/mentorship_requests?**', (r) => r.fulfill({ json: [{ id: 'rq1', user_id: 'u2', topic: 'Reviewing past trades', starts_at: `${at(24 * 9).slice(0, 10)}T12:00:00Z`, note: 'Weekends are fine' }] }));
  await page.route('**/rest/v1/mentorship_sessions?**', (r) => r.fulfill({ json: open }));
  await page.route('**/rest/v1/settings?**', (r) => r.fulfill({ json: { key: 'mentorship_for_members', value: on } }));
}

test('staff set the price, start and end of a session', async ({ page }, info) => {
  await admin(page);
  let sent: Record<string, unknown> | undefined;
  await page.route('**/rest/v1/rpc/admin_save_mentorship_session', (r) => { sent = r.request().postDataJSON() as Record<string, unknown>; return r.fulfill({ json: sid(5) }); });
  await page.goto('/admin/mentorship');
  await expect(page.getByText('Mentorship is hidden from members')).toBeVisible();
  await expect(page.getByText('6 of 10 seats taken')).toBeVisible();
  await shot(page, 'admin', info.project.name);
  await page.getByRole('button', { name: 'New session' }).click();
  const form = page.getByRole('dialog');
  const day = at(24 * 15).slice(0, 10);
  await form.getByRole('textbox', { name: /^Topic/ }).fill('Risk first');
  await form.getByLabel(/^Price per seat/).fill('1,200');
  await form.getByLabel(/^Day/).fill(day);
  await form.getByLabel(/^Start time/).fill('19:00');
  await form.getByLabel(/^End time/).fill('18:00');
  await form.getByRole('button', { name: 'Open session' }).click();
  await expect(form.getByRole('alert')).toContainText('after the start time');
  await form.getByLabel(/^End time/).fill('20:15');
  await expect(form.getByText('1 hour 15 minutes')).toContainText('Google Meet');
  await shot(page, 'admin-form', info.project.name);
  await form.getByRole('button', { name: 'Open session' }).click();
  await expect.poll(() => sent).toMatchObject({ p_id: null, p_topic: 'Risk first', p_price_minor: 120000, p_starts_at: `${day}T11:00:00.000Z`, p_ends_at: `${day}T12:15:00.000Z`, p_seats: 10, p_request_id: null });
  await expect(form).toHaveCount(0);
});

test('accepting a request asks for a price first', async ({ page }) => {
  await admin(page);
  let sent: Record<string, unknown> | undefined;
  await page.route('**/rest/v1/rpc/admin_save_mentorship_session', (r) => { sent = r.request().postDataJSON() as Record<string, unknown>; return r.fulfill({ json: sid(5) }); });
  await page.goto('/admin/mentorship');
  await page.getByRole('button', { name: /^Accept request: Reviewing past trades, Marco/ }).click();
  const form = page.getByRole('dialog', { name: 'Open a session for Marco' });
  await expect(form.getByLabel(/^Start time/)).toHaveValue('20:00');
  await expect(form.getByLabel(/^End time/)).toHaveValue('20:50');
  await form.getByLabel(/^Price per seat/).fill('650');
  await form.getByRole('button', { name: 'Open session' }).click();
  await expect.poll(() => sent).toMatchObject({ p_request_id: 'rq1', p_price_minor: 65000, p_topic: 'Reviewing past trades' });
});

test('who paid is in Payments, filtered to the session', async ({ page }, info) => {
  await admin(page, true);
  const queries: URLSearchParams[] = [];
  await page.route('**/rest/v1/payment_submissions?**', (r) => {
    queries.push(new URL(r.request().url()).searchParams);
    return r.fulfill({ json: [{ id: 'p1', order_id: 'b5300000-0000-4000-8000-000000000001', user_id: USER_ID, reference_number: 'SAMPLE-204', amount_minor: 50000, created_at: at(-2), orders: { status: 'paid', order_items: [{ title_snapshot: 'Group mentorship: Reading price charts' }] } }] });
  });
  await page.goto('/admin/mentorship');
  await page.getByRole('link', { name: 'See who paid for Reading price charts' }).click();
  await expect(page).toHaveURL(/status=approved&for=mentorship&session=/);
  await expect(page.getByRole('row').filter({ hasText: 'SAMPLE-204' })).toContainText('Ana');
  expect(queries.at(-1)!.get('orders.mentorship_bookings.session_id')).toBe(`eq.${sid(1)}`);
  await shot(page, 'admin-payments', info.project.name);
  await page.getByLabel('Session', { exact: true }).selectOption('');
  await expect.poll(() => queries.at(-1)!.get('orders.order_items.product_kind')).toBe('eq.mentorship');
  await page.getByLabel('Payments for').selectOption('other');
  await expect.poll(() => queries.at(-1)!.get('orders.order_items.product_kind')).toBe('neq.mentorship');
});
