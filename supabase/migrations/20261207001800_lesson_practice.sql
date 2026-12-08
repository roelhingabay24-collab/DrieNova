create table public.lesson_practice (
  lesson_id uuid primary key references public.lessons(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 400),
  option_a text not null check (char_length(btrim(option_a)) between 1 and 200),
  option_b text not null check (char_length(btrim(option_b)) between 1 and 200),
  option_c text not null check (char_length(btrim(option_c)) between 1 and 200),
  correct_option text not null check (correct_option in ('option_a', 'option_b', 'option_c')),
  explanation text not null check (char_length(btrim(explanation)) between 1 and 600)
);
alter table public.lesson_practice enable row level security;
revoke all on public.lesson_practice from public, anon, authenticated;
grant select on public.lesson_practice to anon, authenticated;
grant insert, update, delete on public.lesson_practice to authenticated;
create policy lesson_practice_access on public.lesson_practice for select to anon, authenticated
  using (private.can_access_lesson(auth.uid(), lesson_id));
create policy lesson_practice_staff on public.lesson_practice for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create trigger audit_lesson_practice after insert or update or delete on public.lesson_practice
  for each row execute function private.audit_row();
