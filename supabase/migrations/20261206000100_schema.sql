-- DrieNova core schema.
-- Conventions: UUID keys, PHP integer centavos (never floating point), timestamptz in UTC,
-- every exposed table gets RLS in 20261206000200_access.sql (deny by default).

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- enums
create type public.app_role        as enum ('admin', 'owner');
create type public.account_status  as enum ('active', 'suspended');
create type public.content_status  as enum ('draft', 'published', 'archived');
create type public.order_status    as enum ('pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded', 'disputed');
create type public.product_kind    as enum ('course', 'plan');
create type public.discount_type   as enum ('fixed', 'percent');
create type public.promo_scope     as enum ('all', 'course', 'plan');
create type public.redemption_state as enum ('reserved', 'committed', 'released');
create type public.trade_direction as enum ('long', 'short');
create type public.trade_status    as enum ('draft', 'open', 'closed', 'cancelled');
create type public.trade_update_kind as enum ('note', 'outcome', 'correction');
create type public.trade_outcome   as enum ('target_hit', 'stopped_out', 'breakeven', 'closed_manually', 'invalidated');
create type public.moderation_status as enum ('visible', 'hidden', 'removed');
create type public.report_status   as enum ('open', 'actioned', 'dismissed');

-- ---------------------------------------------------------------- shared trigger
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- identity
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 2 and 40),
  avatar_path   text check (avatar_path is null or char_length(avatar_path) <= 300),
  status        public.account_status not null default 'active',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.user_roles (
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.app_role not null,
  granted_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---------------------------------------------------------------- academy
create table public.courses (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title         text not null check (char_length(title) between 3 and 120),
  summary       text not null default '' check (char_length(summary) <= 300),
  description   text not null default '' check (char_length(description) <= 10000),
  price_minor   integer not null check (price_minor >= 0),
  currency      char(3) not null default 'PHP' check (currency = 'PHP'),
  status        public.content_status not null default 'draft',
  thumbnail_path text,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index courses_status_idx on public.courses (status);

create table public.chapters (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index chapters_course_sort_idx on public.chapters (course_id, sort_order);

create table public.lessons (
  id               uuid primary key default gen_random_uuid(),
  chapter_id       uuid not null references public.chapters (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 120),
  summary          text not null default '' check (char_length(summary) <= 1000),
  sort_order       integer not null default 0,
  is_preview       boolean not null default false,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  status           public.content_status not null default 'draft',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index lessons_chapter_sort_idx on public.lessons (chapter_id, sort_order);

-- Private object keys. Never readable by members; playback goes through get-signed-media.
create table public.lesson_assets (
  id          uuid primary key default gen_random_uuid(),
  lesson_id   uuid not null unique references public.lessons (id) on delete cascade,
  bucket      text not null default 'course-media' check (bucket in ('course-media', 'public-previews')),
  object_path text not null check (char_length(object_path) between 1 and 500),
  media_type  text not null default 'video/mp4' check (media_type in ('video/mp4', 'video/webm', 'application/pdf')),
  size_bytes  bigint check (size_bytes is null or size_bytes >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.lesson_progress (
  user_id          uuid not null references auth.users (id) on delete cascade,
  lesson_id        uuid not null references public.lessons (id) on delete cascade,
  position_seconds integer not null default 0 check (position_seconds >= 0),
  completed_at     timestamptz,
  updated_at       timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- ---------------------------------------------------------------- membership
create table public.plans (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                text not null check (char_length(name) between 2 and 80),
  description         text not null default '' check (char_length(description) <= 2000),
  price_minor         integer not null check (price_minor >= 0),
  currency            char(3) not null default 'PHP' check (currency = 'PHP'),
  duration_days       integer not null default 30 check (duration_days between 1 and 366),
  includes_trade_feed boolean not null default true,
  includes_community  boolean not null default true,
  enabled             boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.plan_courses (
  plan_id   uuid not null references public.plans (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  primary key (plan_id, course_id)
);

-- ---------------------------------------------------------------- commerce
create table public.promotions (
  id               uuid primary key default gen_random_uuid(),
  code             text check (code is null or code ~ '^[A-Z0-9_-]{3,32}$'),
  label            text not null check (char_length(label) between 2 and 80),
  enabled          boolean not null default false,
  discount_type    public.discount_type not null,
  discount_value   integer not null,
  scope            public.promo_scope not null default 'all',
  scope_product_id uuid,
  starts_at        timestamptz,
  ends_at          timestamptz,
  max_redemptions  integer check (max_redemptions is null or max_redemptions > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((discount_type = 'percent' and discount_value between 1 and 100)
      or (discount_type = 'fixed'   and discount_value > 0)),
  check ((scope = 'all' and scope_product_id is null) or (scope <> 'all' and scope_product_id is not null)),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create unique index promotions_code_uidx on public.promotions (code) where code is not null;

create table public.orders (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete restrict,
  status                public.order_status not null default 'pending',
  subtotal_minor        integer not null check (subtotal_minor >= 0),
  discount_minor        integer not null default 0 check (discount_minor >= 0),
  total_minor           integer not null check (total_minor >= 0),
  currency              char(3) not null default 'PHP' check (currency = 'PHP'),
  promotion_id          uuid references public.promotions (id),
  provider              text not null default 'paymongo',
  provider_checkout_id  text unique,
  provider_payment_id   text unique,
  expires_at            timestamptz not null default (now() + interval '1 hour'),
  paid_at               timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (total_minor = subtotal_minor - discount_minor)
);
create index orders_user_created_idx on public.orders (user_id, created_at desc);
create index orders_pending_expiry_idx on public.orders (expires_at) where status = 'pending';

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  product_kind     public.product_kind not null,
  product_id       uuid not null,
  title_snapshot   text not null,
  unit_price_minor integer not null check (unit_price_minor >= 0),
  quantity         integer not null default 1 check (quantity = 1),
  duration_days    integer check (duration_days is null or duration_days > 0)
);
create index order_items_order_idx on public.order_items (order_id);

create table public.promotion_redemptions (
  id             uuid primary key default gen_random_uuid(),
  promotion_id   uuid not null references public.promotions (id),
  order_id       uuid not null unique references public.orders (id) on delete cascade,
  user_id        uuid not null references auth.users (id),
  state          public.redemption_state not null default 'reserved',
  reserved_until timestamptz not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index promotion_redemptions_promo_idx on public.promotion_redemptions (promotion_id, state);

create table public.payment_events (
  id                uuid primary key default gen_random_uuid(),
  provider          text not null default 'paymongo',
  provider_event_id text not null,
  event_type        text not null,
  order_id          uuid references public.orders (id),
  amount_minor      integer,
  currency          char(3),
  livemode          boolean not null default false,
  outcome           text not null,
  metadata          jsonb not null default '{}'::jsonb,
  received_at       timestamptz not null default now(),
  unique (provider, provider_event_id)
);
create index payment_events_order_idx on public.payment_events (order_id);

create table public.memberships (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  plan_id    uuid not null references public.plans (id),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  order_id   uuid unique references public.orders (id),
  granted_by uuid references auth.users (id),
  reason     text,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (order_id is not null or (granted_by is not null and reason is not null))
);
create index memberships_user_ends_idx on public.memberships (user_id, ends_at desc);

create table public.entitlements (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  course_id       uuid not null references public.courses (id),
  source_order_id uuid references public.orders (id),
  granted_by      uuid references auth.users (id),
  reason          text,
  starts_at       timestamptz not null default now(),
  ends_at         timestamptz,
  revoked_at      timestamptz,
  revoke_reason   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (source_order_id is not null or (granted_by is not null and reason is not null))
);
create unique index entitlements_order_course_uidx on public.entitlements (source_order_id, course_id) where source_order_id is not null;
create index entitlements_user_course_idx on public.entitlements (user_id, course_id);

-- ---------------------------------------------------------------- daily trades
create table public.trade_posts (
  id           uuid primary key default gen_random_uuid(),
  instrument   text not null check (instrument ~ '^[A-Z0-9./:_-]{1,24}$'),
  direction    public.trade_direction not null,
  timeframe    text check (timeframe is null or char_length(timeframe) <= 12),
  entry_price  numeric(20, 8) check (entry_price is null or entry_price > 0),
  target_prices numeric(20, 8)[] not null default '{}',
  stop_price   numeric(20, 8) check (stop_price is null or stop_price > 0),
  rationale    text not null check (char_length(rationale) between 10 and 5000),
  chart_path   text,
  status       public.trade_status not null default 'draft',
  published_at timestamptz,
  expires_at   timestamptz,
  created_by   uuid not null references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((published_at is null and expires_at is null and status = 'draft')
      or (published_at is not null and expires_at is not null and expires_at > published_at and status <> 'draft')),
  check (cardinality(target_prices) <= 5)
);
create index trade_posts_published_idx on public.trade_posts (published_at desc);
create index trade_posts_expires_idx on public.trade_posts (expires_at);

create table public.trade_updates (
  id         uuid primary key default gen_random_uuid(),
  trade_id   uuid not null references public.trade_posts (id) on delete cascade,
  kind       public.trade_update_kind not null,
  outcome    public.trade_outcome,
  notes      text not null check (char_length(notes) between 1 and 2000),
  author_id  uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  check ((kind = 'outcome') = (outcome is not null))
);
create index trade_updates_trade_idx on public.trade_updates (trade_id, created_at);

-- ---------------------------------------------------------------- community (P1)
create table public.community_posts (
  id                uuid primary key default gen_random_uuid(),
  author_id         uuid not null references auth.users (id) on delete cascade,
  body              text not null check (char_length(btrim(body)) between 1 and 4000),
  moderation_status public.moderation_status not null default 'visible',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index community_posts_created_idx on public.community_posts (created_at desc);

create table public.comments (
  id                uuid primary key default gen_random_uuid(),
  post_id           uuid not null references public.community_posts (id) on delete cascade,
  author_id         uuid not null references auth.users (id) on delete cascade,
  body              text not null check (char_length(btrim(body)) between 1 and 2000),
  moderation_status public.moderation_status not null default 'visible',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index comments_post_created_idx on public.comments (post_id, created_at);

create table public.reactions (
  post_id    uuid not null references public.community_posts (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  type       text not null check (type in ('like', 'insightful')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, type)
);

create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'user')),
  target_id   uuid not null,
  reason      text not null check (char_length(reason) between 3 and 1000),
  status      public.report_status not null default 'open',
  resolved_by uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_status_idx on public.reports (status, created_at);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  type       text not null,
  payload    jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------- configuration and audit
create table public.settings (
  key        text primary key check (key ~ '^[a-z0-9_]+$'),
  value      jsonb not null,
  description text not null default '',
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  changes     jsonb not null default '{}'::jsonb,
  reason      text,
  created_at  timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

-- Proposed defaults (owner decisions pending, see docs/product-requirements.md §Pending decisions).
insert into public.settings (key, value, description) values
  ('trade_visibility_days',    '30',   'Days a published trade stays visible to members. Applies to future posts only.'),
  ('checkout_order_ttl_minutes','60',  'Minutes a pending order and its promotion reservation stay valid.'),
  ('checkout_min_total_minor', '2000', 'Smallest payable total in centavos. VERIFY against PayMongo merchant limits before launch.'),
  ('signed_url_ttl_seconds',   '300',  'Lifetime of signed media links.'),
  ('community_posts_per_hour', '10',   'Rate limit per member for new community posts.'),
  ('community_comments_per_hour','60', 'Rate limit per member for new comments.');

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','courses','chapters','lessons','lesson_assets','lesson_progress','plans','promotions','orders',
                           'promotion_redemptions','memberships','entitlements','trade_posts','community_posts',
                           'comments','reports'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;
