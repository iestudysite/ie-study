-- Only if you ran schema.sql BEFORE session 4 was merged. Safe to run more than once.
alter table public.settings add column if not exists term_started_at date;
alter table public.profiles add column if not exists level_updated_at timestamptz;
drop policy if exists "settings readable by signed-in users" on public.settings;
create policy "settings readable by signed-in users" on public.settings for select to authenticated using (true);
