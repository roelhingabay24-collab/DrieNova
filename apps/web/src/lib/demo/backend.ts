/*
  DEMO BACKEND. Sample data only: not real courses, trades, members, orders or revenue.

  Answers the Supabase HTTP API (auth, PostgREST, RPC, functions, storage) from memory, so the app
  can be explored without a Supabase project. It is only loaded when no backend is configured AND
  demo mode is allowed (development, or VITE_DEMO_MODE=true at build time); see lib/supabase.ts.
  Nothing here is a security boundary: real access control lives in Postgres RLS on a real project.
  Changes made while exploring live in memory and reset on reload.
*/

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

import { DEMO_MFA_CODE, DEMO_PASSWORD } from './accounts';

const MEMBER_ID = 'd0000000-0000-4000-8000-000000000001';
const OWNER_ID = 'd0000000-0000-4000-8000-000000000002';
const MARCO_ID = 'd0000000-0000-4000-8000-000000000003';

interface DemoUser { id: string; email: string; name: string; owner: boolean; member: boolean }
const users: DemoUser[] = [
  { id: MEMBER_ID, email: 'ana@demo.test', name: 'Ana', owner: false, member: true },
  { id: OWNER_ID, email: 'owner@demo.test', name: 'Rey', owner: true, member: false },
];

type Row = Record<string, unknown>;

const course1 = { id: 'c1000000-0000-4000-8000-000000000001', slug: 'price-action-101', title: 'Price Action 101', summary: 'Read raw price: candles, structure, and where a trade idea is wrong.', description: 'Eight short lessons.\nEach one shows a single idea on a real chart.', price_minor: 149900, currency: 'PHP', status: 'published', thumbnail_path: null, published_at: iso(-20), created_at: iso(-30) };
const course2 = { id: 'c1000000-0000-4000-8000-000000000002', slug: 'risk-first', title: 'Risk First', summary: 'Position sizing, stops and keeping a trading journal.', description: 'Why the stop comes before the target, and how to size a position from it.', price_minor: 99900, currency: 'PHP', status: 'published', thumbnail_path: null, published_at: iso(-10), created_at: iso(-15) };

const lessonRows = [
  { id: 'l1', chapter_id: 'ch1', title: 'Reading a candle', summary: 'Open, high, low, close: what each tells you.', sort_order: 1, is_preview: true, duration_seconds: 312, status: 'published', course: course1.id },
  { id: 'l2', chapter_id: 'ch1', title: 'Market structure', summary: 'Higher highs, higher lows, and when the pattern breaks.', sort_order: 2, is_preview: false, duration_seconds: 545, status: 'published', course: course1.id },
  { id: 'l3', chapter_id: 'ch2', title: 'Invalidation levels', summary: 'Where the idea is wrong, decided before entry.', sort_order: 1, is_preview: false, duration_seconds: 401, status: 'published', course: course1.id },
  { id: 'l9', chapter_id: 'ch9', title: 'Sizing from the stop', summary: 'Risk a fixed share of the account, not a fixed lot.', sort_order: 1, is_preview: true, duration_seconds: 380, status: 'published', course: course2.id },
];
const chapterRows = [
  { id: 'ch1', course_id: course1.id, title: 'Foundations', sort_order: 1 },
  { id: 'ch2', course_id: course1.id, title: 'Managing the trade', sort_order: 2 },
  { id: 'ch9', course_id: course2.id, title: 'Position sizing', sort_order: 1 },
];

function lessonsOf(chapterId: string) {
  return lessonRows.filter((l) => l.chapter_id === chapterId).map(({ course: _c, ...l }) => ({ ...l, lesson_assets: [] }));
}
function withChapters(c: Row) {
  return { ...c, chapters: chapterRows.filter((ch) => ch.course_id === c.id).map((ch) => ({ ...ch, lessons: lessonsOf(ch.id) })) };
}

/** Mutable in-memory tables. Rows that depend on who is signed in are built per request in view(). */
const store: Record<string, Row[]> = {
  courses: [withChapters(course1), withChapters(course2)],
  chapters: chapterRows.map((ch) => ({ ...ch, lessons: lessonsOf(ch.id) })),
  lessons: lessonRows.map(({ course, ...l }) => ({ ...l, chapters: { course_id: course } })),
  plans: [{ id: 'p1', slug: 'monthly', name: 'Monthly membership', description: 'The trading journal, the community, and Risk First while active.', price_minor: 49900, duration_days: 30, includes_trade_feed: true, includes_community: true, enabled: true }],
  profiles: [
    { id: MEMBER_ID, display_name: 'Ana', status: 'active' },
    { id: OWNER_ID, display_name: 'Rey', status: 'active' },
    { id: MARCO_ID, display_name: 'Marco', status: 'active' },
  ],
  user_roles: [{ user_id: OWNER_ID, role: 'owner' }],
  memberships: [{ id: 'm1', user_id: MEMBER_ID, plan_id: 'p1', starts_at: iso(-26), ends_at: iso(4), revoked_at: null, reason: null, order_id: 'o2', plans: { name: 'Monthly membership', includes_trade_feed: true, plan_courses: [{ courses: course2 }] } }],
  entitlements: [{ id: 'e1', user_id: MEMBER_ID, course_id: course1.id, starts_at: iso(-12), revoked_at: null, ends_at: null, reason: null, source_order_id: 'o1', created_at: iso(-12), courses: course1 }],
  lesson_progress: [{ user_id: MEMBER_ID, lesson_id: 'l1', position_seconds: 312, completed_at: iso(-2) }],
  trade_posts: [
    { id: 't1', instrument: 'BTCUSDT', direction: 'long', timeframe: '4H', entry_price: '64250', target_prices: ['66000', '67800'], stop_price: '62900', rationale: 'Higher low held at the prior range high. Entry on the retest; the idea is wrong below 62,900.', chart_path: null, status: 'open', published_at: iso(-3), expires_at: iso(27), created_at: iso(-3),
      trade_updates: [{ id: 'u1', trade_id: 't1', kind: 'note', outcome: null, notes: 'Stop moved to entry after the first push.', created_at: iso(-1) }] },
    { id: 't3', instrument: 'XAU/USD', direction: 'short', timeframe: '1H', entry_price: '2412.5', target_prices: ['2398.0'], stop_price: '2421.0', rationale: 'Failed breakout above the New York open high. Wrong above 2,421.', chart_path: null, status: 'open', published_at: iso(-6), expires_at: iso(24), created_at: iso(-6), trade_updates: [] },
    { id: 't2', instrument: 'EUR/USD', direction: 'short', timeframe: '1H', entry_price: '1.0861', target_prices: ['1.0820'], stop_price: '1.0889', rationale: 'Failed breakout above the London high; looking for a return into the range.', chart_path: null, status: 'closed', published_at: iso(-25), expires_at: iso(5), created_at: iso(-25),
      trade_updates: [{ id: 'u2', trade_id: 't2', kind: 'outcome', outcome: 'stopped_out', notes: 'Stopped out on the New York open.', created_at: iso(-24) }] },
  ],
  trade_updates: [],
  // Admin-led community: only the owner posts; members comment and reply.
  community_posts: [
    { id: 'cp0', author_id: OWNER_ID, title: 'How to use the community', body: 'Every week I post a market structure review, lesson notes and announcements here.\n\nAsk questions in the comments. Keep it about process and risk: no signals for sale, no promised returns.', kind: 'announcement', media: [], comments_enabled: false, moderation_status: 'visible', published_at: iso(-9), pinned_at: iso(-9), edited_at: null, created_at: iso(-9) },
    { id: 'cp1', author_id: OWNER_ID, title: 'Weekly market structure review', body: 'This week: the 4H range on BTC. The retest looked clean but volume was thin, so I waited for a close back inside before trusting it.\n\nMark where your idea would be wrong before you look at the target.', kind: 'education', media: [], comments_enabled: true, moderation_status: 'visible', published_at: iso(-0.1), pinned_at: null, edited_at: null, created_at: iso(-0.1) },
    { id: 'cp2', author_id: OWNER_ID, title: 'New lesson: invalidation levels', body: 'The invalidation lesson in Price Action 101 is live. Watch it before Thursday’s review.', kind: 'announcement', media: [], comments_enabled: true, moderation_status: 'visible', published_at: iso(-2), pinned_at: null, edited_at: null, created_at: iso(-2) },
    { id: 'cp3', author_id: OWNER_ID, title: 'Draft: risk checklist', body: 'Not published yet.', kind: 'education', media: [], comments_enabled: true, moderation_status: 'visible', published_at: null, pinned_at: null, edited_at: null, created_at: iso(-0.02) },
  ],
  comments: [
    { id: 'cm1', post_id: 'cp1', parent_id: null, author_id: MARCO_ID, body: 'How did you mark the support zone?', moderation_status: 'visible', edited_at: null, created_at: iso(-0.08) },
    { id: 'cm2', post_id: 'cp1', parent_id: 'cm1', author_id: OWNER_ID, body: 'From the last two 4H closes that held. We cover it in the market structure lesson.', moderation_status: 'visible', edited_at: null, created_at: iso(-0.06) },
    { id: 'cm3', post_id: 'cp1', parent_id: null, author_id: MEMBER_ID, body: 'Same. Waiting for a close back inside before I trust it.', moderation_status: 'visible', edited_at: null, created_at: iso(-0.05) },
  ],
  orders: [
    { id: 'o1', user_id: MEMBER_ID, status: 'paid', subtotal_minor: 149900, discount_minor: 14990, total_minor: 134910, currency: 'PHP', created_at: iso(-12), paid_at: iso(-12), order_items: [{ title_snapshot: 'Price Action 101', product_kind: 'course' }] },
    { id: 'o2', user_id: MEMBER_ID, status: 'paid', subtotal_minor: 49900, discount_minor: 0, total_minor: 49900, currency: 'PHP', created_at: iso(-26), paid_at: iso(-26), order_items: [{ title_snapshot: 'Monthly membership', product_kind: 'plan' }] },
  ],
  reports: [{ id: 'r1', target_type: 'comment', target_id: 'cm1', reason: 'Sounds like a signal for sale.', status: 'open', reporter_id: MEMBER_ID, created_at: iso(-0.05) }],
  settings: [
    { key: 'trade_visibility_days', value: 30, description: 'Days a published trade stays visible to members. Applies to future posts only.', updated_at: iso(-5) },
    { key: 'manual_order_ttl_hours', value: 72, description: 'Hours a bank-transfer order stays open for payment.', updated_at: iso(-30) },
    { key: 'payment_review_eta', value: 'Within 1 business day', description: 'How long payment verification usually takes, as shown to buyers at checkout (up to 60 characters).', updated_at: iso(-30) },
    { key: 'payment_checkout_note', value: 'We review your payment and activate your access once the transfer appears in our account. You will get a notification when it is approved.', description: 'Shown to buyers under "Wait for verification" at checkout (up to 500 characters).', updated_at: iso(-30) },
  ],
  audit_logs: [{ id: 1, actor_id: OWNER_ID, action: 'update', entity_type: 'courses', entity_id: course1.id, changes: { price_minor: { from: 129900, to: 149900 } }, reason: 'Launch pricing ended', created_at: iso(-4) }],
  promotions: [{ id: 'pr1', code: 'LAUNCH10', label: 'Launch week', enabled: true, discount_type: 'percent', discount_value: 10, scope: 'all', scope_product_id: null, starts_at: iso(-7), ends_at: iso(7), max_redemptions: 100, created_at: iso(-7) }],
  promotion_redemptions: [{ promotion_id: 'pr1', state: 'committed' }],
  payment_accounts: [
    { id: 'pa1', kind: 'bank', label: 'BDO Savings', account_name: 'DrieNova Learning (demo)', account_number: '0000 1234 5678', qr_path: null, logo_path: null, instructions: 'InstaPay and PESONet transfers accepted. Demo account: do not send money.', enabled: true, sort_order: 0, created_at: iso(-30), updated_at: iso(-30) },
    { id: 'pa2', kind: 'ewallet', label: 'GCash', account_name: 'R. D. (demo)', account_number: '0917 000 0000', qr_path: null, logo_path: null, instructions: 'Demo account: do not send money.', enabled: true, sort_order: 1, created_at: iso(-30), updated_at: iso(-30) },
  ],
  payment_submissions: [],
  // Video Library: Ana has an active membership and owns Price Action 101 (not Risk First).
  videos: [
    { id: 'v1', title: 'Weekly market review: ranges and failed breakouts', description: 'Three ranges from last week, where each idea was wrong, and what we did about it.', category: 'market_review', access: 'membership', course_id: null, object_path: 'videos/demo-1.mp4', thumbnail_path: null, duration_seconds: 742, publish_at: iso(-0.5), expires_at: iso(30), created_at: iso(-0.5), courses: null },
    { id: 'v2', title: 'Market structure in 15 minutes', description: 'Higher highs, higher lows, and the moment the pattern breaks.', category: 'tutorial', access: 'all_members', course_id: null, object_path: 'videos/demo-2.mp4', thumbnail_path: null, duration_seconds: 912, publish_at: iso(-3), expires_at: null, created_at: iso(-3), courses: null },
    { id: 'v3', title: 'Entries and exits: the retest', description: 'Planning the entry, the stop and the target before the trade.', category: 'strategy', access: 'membership_or_course', course_id: course1.id, object_path: 'videos/demo-3.mp4', thumbnail_path: null, duration_seconds: 1440, publish_at: iso(-6), expires_at: null, created_at: iso(-6), courses: { slug: course1.slug, title: course1.title } },
    { id: 'v4', title: 'Sizing drills for Risk First students', description: 'Worked examples: risk a fixed share of the account from the stop distance.', category: 'risk_management', access: 'course_buyers', course_id: course2.id, object_path: 'videos/demo-4.mp4', thumbnail_path: null, duration_seconds: 655, publish_at: iso(-8), expires_at: null, created_at: iso(-8), courses: { slug: course2.slug, title: course2.title } },
    { id: 'v5', title: 'After a losing week', description: 'Keeping the process when results are bad.', category: 'psychology', access: 'membership', course_id: null, object_path: 'videos/demo-5.mp4', thumbnail_path: null, duration_seconds: 530, publish_at: iso(-10), expires_at: null, created_at: iso(-10), courses: null },
    { id: 'v6', title: 'Mentorship call: journal reviews', description: 'Members’ journals, reviewed live (shared with permission).', category: 'mentorship', access: 'membership', course_id: null, object_path: 'videos/demo-6.mp4', thumbnail_path: null, duration_seconds: 2710, publish_at: iso(-14), expires_at: null, created_at: iso(-14), courses: null },
    { id: 'v7', title: 'Draft: weekly highlights', description: '', category: 'highlight', access: 'membership', course_id: null, object_path: null, thumbnail_path: null, duration_seconds: 0, publish_at: null, expires_at: null, created_at: iso(-0.1), courses: null },
  ],
  video_progress: [{ user_id: MEMBER_ID, video_id: 'v3', position_seconds: 610, completed_at: null, updated_at: iso(-0.2) }],
  video_bookmarks: [{ user_id: MEMBER_ID, video_id: 'v2', created_at: iso(-1) }],
  invitation_requests: [
    { id: 'ir1', full_name: 'Bea Reyes', email: 'bea@demo.test', about: 'Two years on forex, mostly news trading. I want a proper process for risk and journaling.', status: 'pending', review_note: null, reviewed_at: null, created_at: iso(-0.3) },
    { id: 'ir2', full_name: 'Carlo Mendoza', email: 'carlo@demo.test', about: '', status: 'pending', review_note: null, reviewed_at: null, created_at: iso(-1.2) },
  ],
  invitations: [
    { id: 'iv1', code: 'A1B2C3D4E5F6', email: 'marco@demo.test', note: 'Request from Marco', expires_at: iso(-26), created_at: iso(-40), used_at: iso(-40), revoked_at: null },
    { id: 'iv2', code: '0F1E2D3C4B5A', email: null, note: 'Seminar guest', expires_at: iso(9), created_at: iso(-5), used_at: null, revoked_at: null },
  ],
};

// A transfer from Marco waiting for the owner to review, so the admin queue has something in it.
const marcoOrder: Row = {
  id: 'd0000000-0000-4000-8000-00000000a001', user_id: MARCO_ID, status: 'pending', provider: 'manual', subtotal_minor: 99900, discount_minor: 0,
  total_minor: 99900, currency: 'PHP', expires_at: iso(2.5), created_at: iso(-0.5), paid_at: null,
  order_items: [{ title_snapshot: 'Risk First', product_kind: 'course', product_id: course2.id, duration_days: null }], payment_submissions: [],
};
store.orders!.unshift(marcoOrder);
addSubmission(marcoOrder, store.payment_accounts![1]!, { id: 'd0000000-0000-4000-8000-00000000b001', user_id: MARCO_ID, reference_number: '7012 345 678 901', amount_minor: 99900, paid_on: iso(-0.5).slice(0, 10), receipt_path: `${MARCO_ID}/${marcoOrder.id}/receipt.png`, receipt_sha256: 'a'.repeat(64), created_at: iso(-0.4) });
store.orders!.forEach((o) => { o.provider ??= 'manual'; o.payment_submissions ??= []; });

/** Keeps the embedded copies PostgREST would join (order ↔ submission ↔ account) in step. */
function addSubmission(order: Row, account: Row, fields: Row) {
  const row: Row = {
    status: 'submitted', review_note: null, reviewed_by: null, reviewed_at: null, order_id: order.id, payment_account_id: account.id,
    remarks: null, ...fields, payment_accounts: { label: account.label, account_number: account.account_number },
    account_snapshot: { label: account.label, kind: account.kind, account_name: account.account_name, account_number: account.account_number, qr_path: account.qr_path, logo_path: account.logo_path ?? null },
    orders: { id: order.id, status: order.status, total_minor: order.total_minor, order_items: order.order_items },
  };
  store.payment_submissions!.unshift(row);
  (order.payment_submissions as Row[]).push({ status: 'submitted', id: row.id });
  return row;
}

const uploads = new Set<string>([`${MARCO_ID}/${marcoOrder.id}/receipt.png`]);

// ---------- auth ----------

const b64url = (obj: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function fromB64url(s: string) {
  return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) as Record<string, unknown>;
}

function authUser(u: DemoUser) {
  return {
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: iso(-60),
    app_metadata: { provider: 'email' }, user_metadata: { display_name: u.name }, created_at: iso(-60),
    factors: u.owner ? [{ id: `totp-${u.id}`, friendly_name: 'Demo authenticator', factor_type: 'totp', status: 'verified', created_at: iso(-30), updated_at: iso(-30) }] : [],
  };
}

/** An unsigned token in JWT shape. supabase-js only decodes it; nothing trusts it. */
function session(u: DemoUser, aal: 'aal1' | 'aal2') {
  const now = Math.floor(Date.now() / 1000);
  const amr = [{ method: 'password', timestamp: now }, ...(aal === 'aal2' ? [{ method: 'totp', timestamp: now }] : [])];
  const token = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: u.id, email: u.email, role: 'authenticated', aal, amr, exp: now + 3600, iat: now, demo: true })}.demo`;
  return { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: `demo-refresh:${u.id}:${aal}`, user: authUser(u) };
}

function caller(headers: Headers): { user: DemoUser; aal: string } | null {
  const token = headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const p = fromB64url(part);
    const user = users.find((u) => u.id === p.sub);
    return user ? { user, aal: String(p.aal ?? 'aal1') } : null;
  } catch {
    return null;
  }
}

// ---------- responses ----------

const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const authError = (status: number, code: string, message: string) => reply(status, { code, error_code: code, msg: message, message });
const dbError = (status: number, message: string) => reply(status, { code: 'DEMO', message, details: null, hint: null });

// ---------- PostgREST subset ----------

function matches(row: Row, key: string, raw: string): boolean {
  if (key.includes('.') || !(key in row)) return true; // embedded or unknown columns: not filtered in the demo
  let expr = raw;
  let negate = false;
  if (expr.startsWith('not.')) { negate = true; expr = expr.slice(4); }
  const dot = expr.indexOf('.');
  const op = expr.slice(0, dot);
  const val = expr.slice(dot + 1);
  const cell = row[key];
  const str = cell === null || cell === undefined ? null : String(cell);
  let ok: boolean;
  switch (op) {
    case 'eq': ok = str === val; break;
    case 'neq': ok = str !== val; break;
    case 'is': ok = val === 'null' ? cell === null || cell === undefined : String(cell) === val; break;
    case 'in': ok = val.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, '')).includes(str ?? ''); break;
    case 'gt': ok = str !== null && str > val; break;
    case 'gte': ok = str !== null && str >= val; break;
    case 'lt': ok = str !== null && str < val; break;
    case 'lte': ok = str !== null && str <= val; break;
    default: ok = true;
  }
  return negate ? !ok : ok;
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and']);

function filterRows(rows: Row[], params: URLSearchParams) {
  let out = rows;
  params.forEach((value, key) => {
    if (!RESERVED.has(key)) out = out.filter((r) => matches(r, key, value));
  });
  return out;
}

function sortRows(rows: Row[], order: string | null) {
  if (!order) return rows;
  const [col, dir] = order.split(',')[0]!.split('.');
  const sign = dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => String(a[col!] ?? '').localeCompare(String(b[col!] ?? ''), undefined, { numeric: true }) * sign);
}

/** What the signed-in caller may read: a rough stand-in for RLS, enough for a believable demo. */
function view(table: string, who: { user: DemoUser; aal: string } | null): Row[] {
  const rows = store[table] ?? [];
  const uid = who?.user.id;
  const staff = Boolean(who?.user.owner && who.aal === 'aal2');
  const now = new Date().toISOString();
  switch (table) {
    case 'user_roles': case 'memberships': case 'entitlements': case 'lesson_progress': case 'orders':
      return staff ? rows : rows.filter((r) => r.user_id === uid);
    case 'trade_posts': {
      if (staff) return rows;
      const memberRow = store.memberships!.find((m) => m.user_id === uid && !m.revoked_at && String(m.ends_at) > now);
      return memberRow ? rows.filter((r) => r.published_at && String(r.expires_at) > now) : [];
    }
    case 'community_posts':
      return staff ? rows : uid ? rows.filter((r) => r.moderation_status === 'visible' && r.published_at && String(r.published_at) <= now) : [];
    case 'comments':
      return uid ? rows.filter((r) => r.moderation_status === 'visible' || r.author_id === uid || staff) : [];
    case 'reports': case 'audit_logs': case 'settings': case 'promotions': case 'promotion_redemptions':
      return staff ? rows : [];
    case 'payment_submissions':
      return staff ? rows : rows.filter((r) => r.user_id === uid);
    case 'payment_accounts':
      return staff ? rows : uid ? rows.filter((r) => r.enabled) : [];
    case 'invitations': case 'invitation_requests':
      return staff ? rows : [];
    case 'videos': {
      if (!uid) return [];
      const live = (r: Row) => r.publish_at && String(r.publish_at) <= now && (!r.expires_at || String(r.expires_at) > now);
      const member = store.memberships!.some((m) => m.user_id === uid && !m.revoked_at && String(m.starts_at) <= now && String(m.ends_at) > now);
      const owns = (courseId: unknown) => store.entitlements!.some((e) => e.user_id === uid && e.course_id === courseId && !e.revoked_at);
      const watch = (r: Row) => staff || (live(r) && (r.access === 'all_members' || (r.access === 'membership' && member)
        || (r.access === 'course_buyers' && owns(r.course_id)) || (r.access === 'membership_or_course' && (member || owns(r.course_id)))));
      return rows.filter((r) => staff || live(r)).map((r) => ({ ...r, can_watch: watch(r) }));
    }
    case 'video_progress': case 'video_bookmarks':
      return rows.filter((r) => r.user_id === uid);
    default:
      return rows;
  }
}

let seq = 100;
const newId = () => `demo-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function rpc(name: string, args: Row, who: { user: DemoUser; aal: string } | null): Response {
  const staff = Boolean(who?.user.owner && who.aal === 'aal2');
  switch (name) {
    case 'my_course_access': {
      const id = String(args.p_course_id);
      const owned = store.entitlements!.some((e) => e.user_id === who?.user.id && e.course_id === id && !e.revoked_at);
      const viaPlan = store.memberships!.some((m) => m.user_id === who?.user.id && !m.revoked_at && String(m.ends_at) > new Date().toISOString()
        && (m.plans as { plan_courses: { courses: Row }[] }).plan_courses.some((pc) => pc.courses.id === id));
      return reply(200, { has_access: owned || viaPlan, via_entitlement: owned });
    }
    case 'admin_revenue_summary':
      if (!staff) return dbError(403, 'permission denied');
      return reply(200, [
        { day: iso(-26).slice(0, 10), paid_orders: 1, gross_minor: 49900, discount_minor: 0 },
        { day: iso(-12).slice(0, 10), paid_orders: 1, gross_minor: 149900, discount_minor: 14990 },
        { day: iso(-3).slice(0, 10), paid_orders: 2, gross_minor: 199800, discount_minor: 0 },
      ]);
    case 'admin_find_user': {
      if (!staff) return dbError(403, 'permission denied');
      const q = String(args.p_query ?? '').toLowerCase();
      const all = [...users.map((u) => ({ id: u.id, email: u.email, display_name: u.name, status: 'active', created_at: iso(-60) })),
        { id: MARCO_ID, email: 'marco@demo.test', display_name: 'Marco', status: 'active', created_at: iso(-40) }];
      return reply(200, all.filter((u) => u.email.includes(q) || u.display_name.toLowerCase().includes(q)));
    }
    case 'start_bank_transfer': {
      if (!who) return dbError(400, 'not_signed_in');
      const uid = who.user.id;
      const kind = String(args.p_kind);
      const product = kind === 'course' ? store.courses!.find((c) => c.id === args.p_product_id) : store.plans!.find((p) => p.id === args.p_product_id && p.enabled);
      if (!product) return dbError(400, 'product_unavailable');
      if (kind === 'course' && store.entitlements!.some((e) => e.user_id === uid && e.course_id === product.id && !e.revoked_at)) return dbError(400, 'already_owned');
      const open = store.orders!.find((o) => o.user_id === uid && o.status === 'pending'
        && (o.order_items as Row[]).some((i) => i.product_id === product.id));
      if (open && (open.payment_submissions as Row[]).some((p) => p.status === 'submitted')) return dbError(400, 'payment_under_review');
      const code = args.p_promo_code ? String(args.p_promo_code).toUpperCase() : null;
      if (code && code !== 'LAUNCH10') return dbError(400, 'promo_invalid');
      const subtotal = Number(product.price_minor);
      const discount = code ? Math.round(subtotal / 10) : 0;
      const order: Row = {
        id: crypto.randomUUID(), user_id: uid, status: 'pending', provider: 'manual', subtotal_minor: subtotal, discount_minor: discount,
        total_minor: subtotal - discount, currency: 'PHP', expires_at: iso(3), created_at: new Date().toISOString(), paid_at: null,
        order_items: [{ title_snapshot: kind === 'course' ? product.title : product.name, product_kind: kind, product_id: product.id, duration_days: kind === 'plan' ? product.duration_days : null }],
        payment_submissions: [],
      };
      store.orders!.unshift(order);
      return reply(200, { order_id: order.id, subtotal_minor: subtotal, discount_minor: discount, total_minor: order.total_minor, expires_at: order.expires_at, payment_code: `DN-${String(order.id).replace(/-/g, '').slice(0, 8).toUpperCase()}` });
    }
    case 'submit_payment_proof': {
      if (!who) return dbError(400, 'not_signed_in');
      const order = store.orders!.find((o) => o.id === args.p_order_id && o.user_id === who.user.id);
      if (!order) return dbError(400, 'order_not_found');
      if (order.provider !== 'manual') return dbError(400, 'not_bank_transfer');
      if (order.status !== 'pending') return dbError(400, 'order_not_pending');
      const mine = store.payment_submissions!.filter((p) => p.order_id === order.id);
      if (mine.some((p) => p.status !== 'rejected')) return dbError(400, 'proof_already_submitted');
      if (mine.length >= 5) return dbError(400, 'too_many_attempts');
      const account = store.payment_accounts!.find((a) => a.id === args.p_account_id && a.enabled);
      if (!account) return dbError(400, 'account_unavailable');
      if (Number(args.p_amount_minor) !== order.total_minor) return dbError(400, 'amount_mismatch');
      const remarks = String(args.p_remarks ?? '').trim() || null;
      if (remarks && remarks.length > 500) return dbError(400, 'remarks_too_long');
      const path = String(args.p_receipt_path ?? '');
      if (!path.startsWith(`${who.user.id}/${order.id}/`) || !uploads.has(path)) return dbError(400, 'receipt_missing');
      const key = (r: unknown) => String(r).toLowerCase().replace(/[^a-z0-9]/g, '');
      const live = store.payment_submissions!.filter((p) => p.status !== 'rejected');
      if (live.some((p) => p.payment_account_id === account.id && key(p.reference_number) === key(args.p_reference))) return dbError(400, 'duplicate_reference');
      if (live.some((p) => p.receipt_sha256 === args.p_receipt_sha256)) return dbError(400, 'duplicate_receipt');
      const row = addSubmission(order, account, {
        id: crypto.randomUUID(), user_id: who.user.id, reference_number: String(args.p_reference).trim(), amount_minor: Number(args.p_amount_minor),
        paid_on: String(args.p_paid_on), receipt_path: path, receipt_sha256: String(args.p_receipt_sha256), remarks, created_at: new Date().toISOString(),
      });
      return reply(200, row.id);
    }
    case 'payment_guidance': {
      if (!who) return dbError(401, 'permission denied for function payment_guidance');
      const setting = (key: string) => store.settings!.find((r) => r.key === key)?.value;
      return reply(200, { order_ttl_hours: Number(setting('manual_order_ttl_hours') ?? 72), review_eta: String(setting('payment_review_eta') ?? 'Within 1 business day'), checkout_note: String(setting('payment_checkout_note') ?? '') });
    }
    case 'request_invitation': {
      const email = String(args.p_email ?? '').trim().toLowerCase();
      if (String(args.p_full_name ?? '').trim().length < 2) return dbError(400, 'name_invalid');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return dbError(400, 'email_invalid');
      if (!store.invitation_requests!.some((r) => r.email === email && r.status === 'pending')) {
        store.invitation_requests!.unshift({ id: newId(), full_name: String(args.p_full_name).trim(), email, about: String(args.p_about ?? '').trim(), status: 'pending', review_note: null, reviewed_at: null, created_at: new Date().toISOString() });
      }
      return reply(200, null);
    }
    case 'admin_moderate': {
      if (!staff) return dbError(403, 'permission denied');
      const table = args.p_target_type === 'post' ? 'community_posts' : 'comments';
      const row = store[table]!.find((r) => r.id === args.p_target_id);
      if (!row) return dbError(400, 'not_found');
      row.moderation_status = args.p_status;
      store.reports!.filter((r) => r.target_id === row.id && r.status === 'open').forEach((r) => { r.status = 'actioned'; });
      store.audit_logs!.unshift({ id: Date.now(), actor_id: who!.user.id, action: 'moderate', entity_type: String(args.p_target_type), entity_id: String(row.id), changes: { status: args.p_status }, reason: String(args.p_reason ?? ''), created_at: new Date().toISOString() });
      return reply(200, null);
    }
    case 'community_staff_ids':
      return reply(200, who ? store.user_roles!.map((r) => r.user_id) : []);
    case 'check_invitation': {
      const code = String(args.p_code ?? '').toUpperCase();
      const now = new Date().toISOString();
      return reply(200, store.invitations!.some((i) => i.code === code && !i.used_at && !i.revoked_at && String(i.expires_at) > now));
    }
    case 'admin_create_invitation':
    case 'admin_review_invitation_request': {
      if (!staff) return dbError(403, 'forbidden');
      const now = new Date();
      const issue = (email: string | null, note: string, days: number) => {
        const row = { id: newId(), code: crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase(), email, note, expires_at: new Date(now.getTime() + days * DAY).toISOString(), created_at: now.toISOString(), used_at: null, revoked_at: null };
        store.invitations!.unshift(row);
        return row;
      };
      if (name === 'admin_create_invitation') {
        const days = Number(args.p_days ?? 14);
        if (!(days >= 1 && days <= 90)) return dbError(400, 'invitation_days_invalid');
        const row = issue(String(args.p_email ?? '').trim().toLowerCase() || null, String(args.p_note ?? '').trim(), days);
        return reply(200, { id: row.id, code: row.code, expires_at: row.expires_at });
      }
      const req = store.invitation_requests!.find((r) => r.id === args.p_request_id);
      if (!req) return dbError(400, 'request_not_found');
      if (req.status !== 'pending') return dbError(400, 'already_reviewed');
      Object.assign(req, { reviewed_at: now.toISOString(), review_note: args.p_note ? String(args.p_note) : null });
      if (args.p_approve !== true) { req.status = 'declined'; return reply(200, { outcome: 'declined' }); }
      const row = issue(String(req.email), `Request from ${String(req.full_name)}`, 14);
      req.status = 'invited';
      return reply(200, { outcome: 'invited', code: row.code, email: req.email, expires_at: row.expires_at });
    }
    case 'admin_revoke_invitation': {
      if (!staff) return dbError(403, 'forbidden');
      const inv = store.invitations!.find((i) => i.id === args.p_invitation_id && !i.used_at && !i.revoked_at);
      if (!inv) return dbError(400, 'invitation_not_open');
      inv.revoked_at = new Date().toISOString();
      return reply(200, null);
    }
    case 'admin_review_payment': {
      if (!staff) return dbError(403, 'forbidden');
      if (String(args.p_note ?? '').trim().length < 5) return dbError(400, 'reason_required');
      const sub = store.payment_submissions!.find((p) => p.id === args.p_submission_id);
      if (!sub) return dbError(400, 'submission_not_found');
      if (sub.status !== 'submitted') return dbError(400, 'already_reviewed');
      const order = store.orders!.find((o) => o.id === sub.order_id)!;
      const approve = args.p_approve === true;
      const now = new Date().toISOString();
      Object.assign(sub, { status: approve ? 'approved' : 'rejected', review_note: String(args.p_note).trim(), reviewed_by: who!.user.id, reviewed_at: now });
      const embedded = (order.payment_submissions as Row[]).find((p) => p.id === sub.id);
      if (embedded) embedded.status = sub.status;
      if (approve) {
        Object.assign(order, { status: 'paid', paid_at: now, provider_payment_id: `manual:${String(sub.id)}` });
        (sub.orders as Row).status = 'paid';
        const item = (order.order_items as Row[])[0]!;
        if (item.product_kind === 'course') {
          const course = store.courses!.find((c) => c.id === item.product_id);
          store.entitlements!.push({ id: newId(), user_id: order.user_id, course_id: item.product_id, starts_at: now, revoked_at: null, ends_at: null, reason: null, source_order_id: order.id, created_at: now, courses: course });
        } else {
          const plan = store.plans!.find((p) => p.id === item.product_id)!;
          const current = store.memberships!.filter((m) => m.user_id === order.user_id && !m.revoked_at).map((m) => String(m.ends_at)).sort().pop();
          const start = current && current > now ? current : now;
          const ends = new Date(new Date(start).getTime() + Number(plan.duration_days) * DAY).toISOString();
          store.memberships!.push({ id: newId(), user_id: order.user_id, plan_id: plan.id, starts_at: start, ends_at: ends, revoked_at: null, reason: null, order_id: order.id, plans: { name: plan.name, includes_trade_feed: plan.includes_trade_feed, plan_courses: [{ courses: course2 }] } });
        }
      }
      store.audit_logs!.unshift({ id: Date.now(), actor_id: who!.user.id, action: approve ? 'payment_approved' : 'payment_rejected', entity_type: 'payment_submissions', entity_id: sub.id, changes: { status: { from: 'submitted', to: sub.status } }, reason: sub.review_note, created_at: now });
      return reply(200, { submission_id: sub.id, status: sub.status, order_id: order.id });
    }
    default:
      if (name.startsWith('admin_') || name.startsWith('owner_')) {
        if (!staff) return dbError(403, 'permission denied');
        return dbError(400, 'Demo mode: account changes are turned off. Nothing was changed.');
      }
      return reply(200, null);
  }
}

async function rest(method: string, url: URL, headers: Headers, body: string | null): Promise<Response> {
  const who = caller(headers);
  const path = url.pathname.replace(/^\/rest\/v1\//, '');
  const parsed = body ? (JSON.parse(body) as Row | Row[]) : null;
  if (path.startsWith('rpc/')) return rpc(path.slice(4), (parsed as Row) ?? Object.fromEntries(url.searchParams), who);

  const table = path;
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object');
  const wantsRows = (headers.get('prefer') ?? '').includes('return=representation');

  if (method === 'GET' || method === 'HEAD') {
    let rows = sortRows(filterRows(view(table, who), url.searchParams), url.searchParams.get('order'));
    const total = rows.length;
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const limit = url.searchParams.get('limit');
    rows = rows.slice(offset, limit ? offset + Number(limit) : undefined);
    const range = { 'content-range': total ? `${offset}-${offset + rows.length - 1}/${total}` : `*/0` };
    if (method === 'HEAD') return new Response(null, { status: 200, headers: range });
    if (single) return rows[0] ? reply(200, rows[0], range) : reply(406, { code: 'PGRST116', message: 'No rows found' });
    return reply(200, rows, range);
  }

  if (!who) return dbError(401, 'You need to sign in first.');
  const rowsIn = (Array.isArray(parsed) ? parsed : parsed ? [parsed] : []) as Row[];
  const target = (store[table] ??= []);

  const isStaffCaller = Boolean(who.user.owner && who.aal === 'aal2');
  if ((table === 'community_posts' || table === 'videos' || table === 'payment_accounts' || table === 'settings') && !isStaffCaller) return dbError(403, 'new row violates row-level security policy');
  if (table === 'settings' && method === 'PATCH') {
    const texts: Record<string, [number, number]> = { payment_review_eta: [3, 60], payment_checkout_note: [0, 500] };
    const key = url.searchParams.get('key')?.replace(/^eq\./, '') ?? '';
    const value = rowsIn[0]?.value;
    if (texts[key]) {
      if (typeof value !== 'string') return dbError(400, `Setting ${key} must be text`);
      const v = value.trim();
      if (v.length < texts[key][0] || v.length > texts[key][1]) return dbError(400, `Setting ${key} must be ${texts[key][0]} to ${texts[key][1]} characters`);
      rowsIn[0]!.value = v;
    }
  }
  // Mirrors the audit_row trigger for the tables whose history the admin pages show.
  const audit = (action: string, id: unknown, changes: Row) => store.audit_logs!.unshift({
    id: Date.now() + Math.random(), actor_id: who.user.id, action, entity_type: table, entity_id: String(id), changes, reason: null, created_at: new Date().toISOString() });
  const audited = table === 'payment_accounts' || table === 'settings';
  if ((table === 'video_progress' || table === 'video_bookmarks') && rowsIn.some((r) => r.user_id && r.user_id !== who.user.id)) {
    return dbError(403, 'new row violates row-level security policy');
  }
  // Upserts on composite keys (progress) and duplicate saves (bookmarks) update the existing row.
  if (method === 'POST' && (table === 'video_progress' || table === 'video_bookmarks')) {
    for (const r of rowsIn) {
      const existing = target.find((t) => t.user_id === r.user_id && t.video_id === r.video_id);
      if (existing) Object.assign(existing, r, { updated_at: new Date().toISOString() });
      else target.unshift({ ...r, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: r.completed_at ?? null });
    }
    return new Response(null, { status: 201 });
  }
  if (table === 'comments' && method === 'POST' && !isStaffCaller) {
    const post = store.community_posts!.find((p) => p.id === rowsIn[0]?.post_id);
    if (!post?.comments_enabled || rowsIn[0]?.author_id !== who.user.id) return dbError(403, 'new row violates row-level security policy');
  }
  if (table === 'comments' && (method === 'PATCH' || method === 'DELETE') && !isStaffCaller
      && filterRows(target, url.searchParams).some((r) => r.author_id !== who.user.id)) {
    return dbError(403, 'new row violates row-level security policy');
  }

  if (method === 'POST') {
    const created = rowsIn.map((r) => {
      const existing = r.id ? target.find((t) => t.id === r.id) : undefined;
      if (existing) return Object.assign(existing, r);
      const row: Row = { id: newId(), created_at: new Date().toISOString(), ...r };
      if (audited) audit('insert', row.id, { ...row });
      if (table === 'community_posts' || table === 'comments') row.moderation_status = 'visible';
      if (table === 'trade_posts') row.trade_updates = [];
      if (table === 'trade_updates') {
        const trade = store.trade_posts!.find((t) => t.id === r.trade_id);
        (trade?.trade_updates as Row[] | undefined)?.push(row);
      }
      target.unshift(row);
      return row;
    });
    if (single) return reply(201, created[0] ?? null);
    return wantsRows ? reply(201, created) : new Response(null, { status: 201 });
  }

  const affected = filterRows(target, url.searchParams);
  if (method === 'PATCH') {
    affected.forEach((r) => {
      const patch = rowsIn[0] ?? {};
      if (audited) {
        const changes = Object.fromEntries(Object.entries(patch).filter(([k, v]) => JSON.stringify(r[k] ?? null) !== JSON.stringify(v ?? null)).map(([k, v]) => [k, { from: r[k] ?? null, to: v }]));
        if (Object.keys(changes).length) audit('update', table === 'settings' ? r.key : r.id, changes);
      }
      Object.assign(r, patch, audited ? { updated_at: new Date().toISOString() } : {});
    });
  } else if (method === 'DELETE') {
    store[table] = target.filter((r) => !affected.includes(r));
  }
  if (single) return reply(200, affected[0] ?? null);
  return wantsRows ? reply(200, affected) : new Response(null, { status: 204 });
}

// ---------- entry point ----------

function auth(method: string, url: URL, headers: Headers, body: string | null): Response {
  const path = url.pathname.replace(/^\/auth\/v1/, '');
  const data = (body ? JSON.parse(body) : {}) as Row;
  const who = caller(headers);

  if (path === '/token') {
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const user = users.find((u) => u.email === String(data.email ?? '').toLowerCase());
      if (!user || data.password !== DEMO_PASSWORD) return authError(400, 'invalid_credentials', 'Invalid login credentials');
      return reply(200, session(user, 'aal1'));
    }
    if (grant === 'refresh_token') {
      const [, id, aal] = String(data.refresh_token ?? '').split(':');
      const user = users.find((u) => u.id === id);
      return user ? reply(200, session(user, aal === 'aal2' ? 'aal2' : 'aal1')) : authError(400, 'refresh_token_not_found', 'Invalid Refresh Token');
    }
  }
  if (path === '/user' && method === 'GET') return who ? reply(200, authUser(who.user)) : authError(401, 'no_authorization', 'Not signed in');
  if (path === '/logout') return new Response(null, { status: 204 });
  if (path === '/signup') return authError(400, 'signup_disabled', 'Demo mode: new accounts are turned off. Use a demo account on the sign-in page.');
  if (path === '/recover') return reply(200, {});
  if (path === '/user' && method === 'PUT') return authError(400, 'demo', 'Demo mode: passwords cannot be changed.');

  const factor = path.match(/^\/factors\/([^/]+)\/(challenge|verify)$/);
  if (factor && who) {
    if (factor[2] === 'challenge') return reply(200, { id: newId(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    if (data.code !== DEMO_MFA_CODE) return authError(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
    return reply(200, session(who.user, 'aal2'));
  }
  if (path === '/factors') return authError(400, 'demo', 'Demo mode: the demo owner already has an authenticator.');
  return reply(200, {});
}

/** Receipt uploads are remembered by path only (the file stays in the browser); QR uploads are refused. */
function storage(method: string, url: URL, headers: Headers): Response {
  const who = caller(headers);
  const upload = url.pathname.match(/^\/storage\/v1\/object\/payment-receipts\/(.+)$/);
  if (upload && method === 'POST') {
    const path = decodeURIComponent(upload[1]!);
    if (!who || path.split('/')[0] !== who.user.id) return dbError(403, 'new row violates row-level security policy');
    if (uploads.has(path)) return dbError(409, 'The resource already exists');
    uploads.add(path);
    return reply(200, { Key: `payment-receipts/${path}`, Id: newId() });
  }
  if (url.pathname.includes('/object/sign/payment-receipts/')) return dbError(400, 'Demo mode: receipts are not stored, so they cannot be opened. Check the reference number instead.');
  return dbError(400, 'Demo mode: image uploads are turned off.');
}

export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? null : await request.text();
  await new Promise((r) => setTimeout(r, 120)); // a little latency, so loading states are visible
  try {
    if (url.pathname.startsWith('/auth/v1')) return auth(method, url, request.headers, body);
    if (url.pathname.startsWith('/rest/v1')) return await rest(method, url, request.headers, body);
    if (url.pathname.startsWith('/functions/v1/get-signed-media')) return dbError(403, 'Demo mode: video files and chart images are not included, so nothing plays here.');
    if (url.pathname.startsWith('/storage/v1')) return storage(method, url, request.headers);
    return dbError(404, 'Not available in demo mode.');
  } catch (error) {
    return dbError(500, `Demo backend error: ${(error as Error).message}`);
  }
}
