/**
 * Row shapes the web app reads. Hand-maintained until `supabase gen types typescript --linked`
 * is run against the hosted project (see docs/deployment.md); keep in sync with migrations.
 */
export type ContentStatus = 'draft' | 'published' | 'archived';
export type OrderStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'refunded' | 'disputed';
export type TradeDirection = 'long' | 'short';
export type TradeStatus = 'draft' | 'open' | 'closed' | 'cancelled';
export type TradeOutcome = 'target_hit' | 'stopped_out' | 'breakeven' | 'closed_manually' | 'invalidated';
export type ModerationStatus = 'visible' | 'hidden' | 'removed';

export interface Course {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  price_minor: number;
  currency: 'PHP';
  status: ContentStatus;
  thumbnail_path: string | null;
  published_at: string | null;
}

export interface Chapter {
  id: string;
  course_id: string;
  title: string;
  sort_order: number;
}

export interface Lesson {
  id: string;
  chapter_id: string;
  title: string;
  summary: string;
  sort_order: number;
  is_preview: boolean;
  duration_seconds: number | null;
  status: ContentStatus;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_minor: number;
  duration_days: number;
  includes_trade_feed: boolean;
  includes_community: boolean;
  enabled: boolean;
}

export interface TradePost {
  id: string;
  instrument: string;
  direction: TradeDirection;
  timeframe: string | null;
  entry_price: string | null;
  target_prices: string[];
  stop_price: string | null;
  rationale: string;
  chart_path: string | null;
  status: TradeStatus;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface TradeUpdate {
  id: string;
  trade_id: string;
  kind: 'note' | 'outcome' | 'correction';
  outcome: TradeOutcome | null;
  notes: string;
  chart_path?: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  subtotal_minor: number;
  discount_minor: number;
  total_minor: number;
  currency: 'PHP';
  created_at: string;
  paid_at: string | null;
  order_items?: { title_snapshot: string; product_kind: 'course' | 'plan' | 'mentorship' }[];
}

export type CommunityPostKind = 'discussion' | 'announcement' | 'education';
export interface CommunityMedia { type: 'image' | 'video'; path: string; alt?: string }

/** Community posts are written by admins only; members comment and reply. */
export interface CommunityPost {
  id: string;
  author_id: string;
  title: string;
  body: string;
  kind: CommunityPostKind;
  media: CommunityMedia[];
  comments_enabled: boolean;
  moderation_status: ModerationStatus;
  published_at: string | null;
  pinned_at: string | null;
  edited_at: string | null;
  created_at: string;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  parent_id: string | null;
  author_id: string;
  body: string;
  moderation_status: ModerationStatus;
  edited_at: string | null;
  created_at: string;
}

export type VideoCategory = 'tutorial' | 'strategy' | 'highlight' | 'market_review' | 'mentorship' | 'risk_management' | 'psychology';
export type VideoAccess = 'all_members' | 'membership' | 'course_buyers' | 'membership_or_course';

/** A Video Library item. `can_watch` is computed by the database for the current user. */
export interface Video {
  id: string;
  title: string;
  description: string;
  category: VideoCategory;
  access: VideoAccess;
  course_id: string | null;
  object_path: string | null;
  thumbnail_path: string | null;
  duration_seconds: number;
  publish_at: string | null;
  expires_at: string | null;
  created_at: string;
  can_watch?: boolean;
  courses?: { slug: string; title: string } | null;
}

export const VIDEO_CATEGORIES: { value: VideoCategory; label: string }[] = [
  { value: 'tutorial', label: 'Tutorials' },
  { value: 'strategy', label: 'Strategies' },
  { value: 'highlight', label: 'Highlights' },
  { value: 'market_review', label: 'Market reviews' },
  { value: 'mentorship', label: 'Q&A replays' }, // stored value kept; label renamed (owner, 2026-12-19)
  { value: 'risk_management', label: 'Risk management' },
  { value: 'psychology', label: 'Psychology' },
];

export const VIDEO_ACCESS_LABEL: Record<VideoAccess, string> = {
  all_members: 'All members',
  membership: 'Membership',
  course_buyers: 'Course access',
  membership_or_course: 'Membership or course',
};

/** "12 min", "1 h 05 min"; empty for unknown durations. */
export function formatMinutes(seconds: number): string {
  if (!seconds) return '';
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

// ---------------------------------------------------------------- chart library
export type ChartSetup = 'support_resistance' | 'breakout' | 'trend' | 'range' | 'reversal';

export const CHART_SETUPS: { value: ChartSetup; label: string }[] = [
  { value: 'support_resistance', label: 'Support & resistance' },
  { value: 'breakout', label: 'Breakout' },
  { value: 'trend', label: 'Trend' },
  { value: 'range', label: 'Range' },
  { value: 'reversal', label: 'Reversal' },
];

/** Must match the chart_library.timeframe check constraint. */
export const CHART_TIMEFRAMES = ['1m', '5m', '15m', '30m', '1H', '4H', '1D', '1W', '1M'] as const;
export type ChartTimeframe = (typeof CHART_TIMEFRAMES)[number];

export interface LibraryChart {
  id: string;
  title: string;
  symbol: string;
  timeframe: ChartTimeframe;
  setup: ChartSetup;
  note: string;
  image_path: string;
  lesson_id: string | null;
  trade_id: string | null;
  published_at: string | null;
  created_at: string;
  can_view_chart?: boolean;
  lessons?: { id: string; title: string; chapters: { courses: { slug: string } | null } | null } | null;
}

/** Normalises a typed symbol to the stored form (upper case, no spaces), e.g. "eur/usd " -> "EUR/USD". */
export function normalizeChartSymbol(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

/** Same rule as the chart_library.symbol check constraint. */
export const CHART_SYMBOL_RE = /^[A-Z0-9][A-Z0-9./:_-]{0,19}$/;
