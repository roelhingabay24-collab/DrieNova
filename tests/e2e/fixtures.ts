import type { Page, Route } from '@playwright/test';

// SYNTHETIC TEST DATA. Not real courses, trades, members or revenue.
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

export const USER_ID = '00000000-0000-4000-8000-000000000001';

const courses = [
  { id: 'c1000000-0000-4000-8000-000000000001', slug: 'price-action-101', title: 'Price Action 101', summary: 'Read raw price: candles, structure, and where a trade idea is wrong.', description: 'Eight short lessons.\nEach one shows a single idea on a real chart.', price_minor: 149900, currency: 'PHP', status: 'published', thumbnail_path: null, published_at: iso(-20) },
  { id: 'c1000000-0000-4000-8000-000000000002', slug: 'risk-first', title: 'Risk First', summary: 'Position sizing, stops and keeping a trading journal.', description: '', price_minor: 99900, currency: 'PHP', status: 'published', thumbnail_path: null, published_at: iso(-10) },
];

const lessons = [
  { id: 'l1', chapter_id: 'ch1', title: 'Reading a candle', summary: 'Open, high, low, close: what each tells you.', sort_order: 1, is_preview: true, duration_seconds: 312, status: 'published' },
  { id: 'l2', chapter_id: 'ch1', title: 'Market structure', summary: '', sort_order: 2, is_preview: false, duration_seconds: 545, status: 'published' },
  { id: 'l3', chapter_id: 'ch2', title: 'Invalidation levels', summary: '', sort_order: 1, is_preview: false, duration_seconds: 401, status: 'published' },
];

const trades = [
  { id: 't1', instrument: 'BTCUSDT', direction: 'long', timeframe: '4H', entry_price: '64250', target_prices: ['66000', '67800'], stop_price: '62900', rationale: 'Higher low held at the prior range high. Entry on the retest; the idea is wrong below 62,900.', chart_path: 'trades/t1.png', status: 'open', published_at: iso(-3), expires_at: iso(27), created_at: iso(-3),
    trade_updates: [{ id: 'u1', trade_id: 't1', kind: 'note', outcome: null, notes: 'Stop moved to entry after first push.', created_at: iso(-1) }] },
  { id: 't2', instrument: 'EUR/USD', direction: 'short', timeframe: '1H', entry_price: '1.0861', target_prices: ['1.0820'], stop_price: '1.0889', rationale: 'Failed breakout above the London high; looking for a return into the range.', chart_path: null, status: 'closed', published_at: iso(-25), expires_at: iso(5), created_at: iso(-25),
    trade_updates: [{ id: 'u2', trade_id: 't2', kind: 'outcome', outcome: 'stopped_out', notes: 'Stopped out on the NY open.', created_at: iso(-24) }] },
];

function b64url(obj: unknown) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

export function fakeJwt(aal: 'aal1' | 'aal2') {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: USER_ID, role: 'authenticated', aal, exp, email: 'ana@example.test', amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: 0 }] })}.c2ln`;
}

export interface Scenario {
  signedIn?: boolean;
  admin?: boolean;
  aal?: 'aal1' | 'aal2';
  member?: boolean;
  adminMfaRequired?: boolean;
}

export function fixtureSession(s: Scenario) {
  const token = fakeJwt(s.aal ?? 'aal1');
  return {
    access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'fixture-refresh',
    user: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: iso(-60),
      factors: s.aal === 'aal2' ? [{ id: 'f1', factor_type: 'totp', status: 'verified', created_at: iso(-30), updated_at: iso(-30) }] : [] },
  };
}

/** Signs the browser in by seeding supabase-js's storage before the app loads. */
export async function seedSession(page: Page, s: Scenario) {
  if (s.signedIn) await page.addInitScript((value) => localStorage.setItem('sb-fixture-auth-token', value), JSON.stringify(fixtureSession(s)));
}

export async function mockSupabase(page: Page, s: Scenario = {}) {
  await seedSession(page, s);
  await page.route('https://fixture.supabase.test/**', async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const json = (body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(body) ? `0-${body.length}/${body.length}` : '0-0/3', ...headers }, body: JSON.stringify(body) });

    if (path.startsWith('/auth/v1/user')) return json({ id: USER_ID, email: 'ana@example.test', factors: [] });
    if (path === '/auth/v1/factors' && req.method() === 'POST') return json({
      id: 'fixture-totp', type: 'totp', totp: {
        qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>', secret: 'SYNTHETICFACTOR',
      },
    });
    if (path.startsWith('/auth/v1/')) return json({});
    if (path.startsWith('/functions/v1/get-signed-media')) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Fixture mode: media is not served in UI tests.' }) });

    const table = path.replace('/rest/v1/', '');
    const memberships = s.member ? [{ id: 'm1', plan_id: 'p1', starts_at: iso(-26), ends_at: iso(4), revoked_at: null, plans: { name: 'Monthly membership', includes_trade_feed: true, plan_courses: [{ courses: courses[1] }] } }] : [];
    const data: Record<string, unknown> = {
      courses: url.searchParams.get('slug') ? { ...courses[0], chapters: [{ id: 'ch1', course_id: courses[0]!.id, title: 'Foundations', sort_order: 1, lessons: lessons.slice(0, 2) }, { id: 'ch2', course_id: courses[0]!.id, title: 'Managing the trade', sort_order: 2, lessons: lessons.slice(2) }] } : courses,
      plans: [{ id: 'p1', slug: 'monthly', name: 'Monthly membership', description: 'The trading journal, the community, and Risk First while active.', price_minor: 49900, duration_days: 30, includes_trade_feed: true, includes_community: true, enabled: true }],
      user_roles: s.admin ? [{ role: 'owner' }] : [],
      profiles: [{ id: USER_ID, display_name: 'Ana' }, { id: 'u2', display_name: 'Marco' }],
      memberships,
      entitlements: [{ course_id: courses[0]!.id, revoked_at: null, ends_at: null, courses: courses[0] }],
      lessons: [
        { ...lessons[0], chapters: { course_id: courses[0]!.id } }, { ...lessons[1], summary: 'Find the highs and lows that matter, and skip the rest.', chapters: { course_id: courses[0]!.id } },
        { id: 'l9', title: 'Size from the stop', summary: '', sort_order: 1, duration_seconds: 300, chapters: { course_id: courses[1]!.id } }],
      lesson_progress: single ? null : [{ lesson_id: 'l1', completed_at: iso(-2), position_seconds: 0, updated_at: iso(-2) }, { lesson_id: 'l2', completed_at: null, position_seconds: 218, updated_at: iso(-1) }],
      trade_posts: s.member || s.admin ? trades : [],
      community_posts: [
        { id: 'cp1', author_id: 'u2', title: 'Weekly market structure review', body: 'The 4H range on BTC: the retest looked clean but volume was thin.', kind: 'education', media: [], comments_enabled: true, moderation_status: 'visible', published_at: iso(-0.1), pinned_at: null, edited_at: null, created_at: iso(-0.1) },
        { id: 'cp0', author_id: 'u2', title: 'How to use the community', body: 'Ask questions in the comments.', kind: 'announcement', media: [], comments_enabled: false, moderation_status: 'visible', published_at: iso(-9), pinned_at: iso(-9), edited_at: null, created_at: iso(-9) },
      ],
      orders: [{ id: 'o1', status: 'paid', subtotal_minor: 149900, discount_minor: 14990, total_minor: 134910, currency: 'PHP', created_at: iso(-12), paid_at: iso(-12), order_items: [{ title_snapshot: 'Price Action 101', product_kind: 'course' }] }],
      reports: [],
      trailers: [{ id: 'tr1', course_id: null, video_path: '/media/trailers/home.mp4', poster_path: '/media/trailers/home.webp', duration_seconds: 15, enabled: true }],
      'rpc/plan_offers': [],
      'rpc/qa_today': { locked: !s.member, questions: [] },
      'rpc/admin_questions': [],
      // SYNTHETIC chart library rows; can_view_chart mirrors the database rule (membership or staff).
      chart_library: [
        { id: 'chart-1', title: 'Liquidity sweep and reclaim', symbol: 'EUR/USD', timeframe: '1H', setup: 'reversal',
          note: 'Price swept the session low, then closed back above it. The entry waits for the reclaim; the stop sits under the sweep.',
          image_path: 'library/fixture-1.webp', lesson_id: 'l1', trade_id: 't1', published_at: iso(-1), created_at: iso(-1),
          can_view_chart: Boolean(s.member || s.admin), lessons: { id: 'l1', title: 'Reading liquidity', chapters: { courses: { slug: courses[0]!.slug } } } },
        { id: 'chart-2', title: 'Breakout and retest of the range high', symbol: 'BTCUSDT', timeframe: '4H', setup: 'breakout', note: '',
          image_path: 'library/fixture-2.jpg', lesson_id: null, trade_id: null, published_at: iso(-3), created_at: iso(-3),
          can_view_chart: Boolean(s.member || s.admin), lessons: null },
      ],
      'rpc/my_course_access': { has_access: false, via_entitlement: false },
      'rpc/check_invitation': false,
      'rpc/admin_mfa_required': s.adminMfaRequired ?? true,
      'rpc/admin_work_queue': { reviews: 0, requests: 0, expiring_setups: 0, reports: 0, pending_orders: 0, courses: 2, trades: trades.length, revenue: 334710, orders: 3 },
      'rpc/admin_promotion_usage': [{ promotion_id: 'pr1', used: 1 }],
      'rpc/admin_revenue_summary': [
        { day: iso(-3).slice(0, 10), paid_orders: 2, gross_minor: 284810, discount_minor: 14990 },
        { day: iso(-1).slice(0, 10), paid_orders: 1, gross_minor: 49900, discount_minor: 0 },
      ],
      settings: [{ key: 'trade_visibility_days', value: 30, description: 'Days a published trade stays visible to members. Applies to future posts only.', updated_at: iso(-5) }],
      audit_logs: [{ id: 1, actor_id: USER_ID, action: 'update', entity_type: 'courses', entity_id: courses[0]!.id, changes: { price_minor: { from: 129900, to: 149900 } }, reason: null, created_at: iso(-4) }],
      promotions: [{ id: 'pr1', code: 'LAUNCH10', label: 'Launch week', enabled: true, discount_type: 'percent', discount_value: 10, scope: 'all', scope_product_id: null, starts_at: iso(-7), ends_at: iso(7), max_redemptions: 100 }],
      promotion_redemptions: [{ promotion_id: 'pr1' }],
    };
    let body = table in data ? data[table] : [];
    if (table === 'trade_posts' && (s.member || s.admin)) {
      const instrument = url.searchParams.get('instrument')?.slice(7, -1).toLowerCase();
      const outcome = url.searchParams.get('matched_outcome.outcome')?.slice(3);
      if (instrument || outcome) body = trades.filter((trade) => (
        (!instrument || trade.instrument.toLowerCase().includes(instrument))
        && (!outcome || trade.trade_updates.some((update) => update.outcome === outcome))
      ));
    }
    // The member home asks only for payments still open; the one fixture order is paid.
    if (table === 'orders' && url.searchParams.get('status') === 'eq.pending') body = [];
    if (table === 'trailers' && url.searchParams.get('course_id')?.startsWith('eq.')) body = [];
    if (table === 'promotions' && url.searchParams.get('is_plan_sale') === 'eq.true') body = [];
    const idFilter = url.searchParams.get('id');
    if (Array.isArray(body) && idFilter?.startsWith('eq.')) body = body.filter((r) => (r as { id?: string }).id === idFilter.slice(3));
    return json(single && Array.isArray(body) ? body[0] ?? null : body);
  });
}

/**
 * Stands in for Google: its sign-in address sends the browser straight back to the app with a token, which
 * Supabase exchanges for a session. `answer` replaces what comes back after the "#".
 */
export async function mockGoogle(page: Page, s: Scenario = {}, answer?: string) {
  const seen = { asked: [] as URL[], exchanges: [] as { provider: string; id_token: string; nonce: string }[] };
  await page.route('https://accounts.google.com/**', (route) => {
    const url = new URL(route.request().url());
    seen.asked.push(url);
    const back = `${url.searchParams.get('redirect_uri')}#${answer ?? `id_token=fixture-token&state=${url.searchParams.get('state')}`}`;
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` });
  });
  await page.route(/\/auth\/v1\/token\?grant_type=id_token$/, (route) => { seen.exchanges.push(route.request().postDataJSON()); return route.fulfill({ json: fixtureSession(s) }); });
  return seen;
}
