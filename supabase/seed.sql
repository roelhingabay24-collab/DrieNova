-- SYNTHETIC DEMO DATA for a test/staging project only. Never run against production.
-- Creates a draft-free demo catalog. Users, roles and payments are NOT seeded: sign up through the
-- app, then promote your own account with the owner bootstrap in docs/deployment.md.

insert into public.courses (slug, title, summary, description, price_minor, status) values
  ('price-action-101', 'Price Action 101 (demo)', 'Read raw price: candles, structure and invalidation.', 'Demo course for testing. Not real content.', 149900, 'published'),
  ('risk-first', 'Risk First (demo)', 'Position sizing, stops and journaling.', 'Demo course for testing. Not real content.', 99900, 'published')
on conflict (slug) do nothing;

with c as (select id from public.courses where slug = 'price-action-101'),
     ch as (insert into public.chapters (course_id, title, sort_order) select id, 'Foundations', 1 from c returning id)
insert into public.lessons (chapter_id, title, sort_order, is_preview, status, duration_seconds)
select ch.id, v.title, v.ord, v.preview, 'published', v.secs
from ch, (values ('Reading a candle', 1, true, 300), ('Market structure', 2, false, 540)) as v(title, ord, preview, secs);

insert into public.plans (slug, name, description, price_minor, duration_days, enabled) values
  ('monthly', 'Monthly membership (demo)', 'The trading journal and community for 30 days.', 49900, 30, true)
on conflict (slug) do nothing;

insert into public.plan_courses (plan_id, course_id)
select p.id, c.id from public.plans p, public.courses c where p.slug = 'monthly' and c.slug = 'risk-first'
on conflict do nothing;
