-- Live course sections for the schedule builder (/schedule). Run once in the Supabase SQL editor.
-- Safe to run more than once. Free: everything stays in this database.
--
-- Edugate refuses connections from servers outside Saudi Arabia, so an admin or rep refreshes the
-- sections from their own browser: the "Update sections" bookmark reads Edugate's guest
-- "offered courses" page, /admin/sections shows what changed, and Save calls save_sections().
--
-- schedule_data: one row ('current') with every course's sections (open/closed, times,
--   instructors, exam). Approved students read it; nobody writes it directly.
-- section_changes: one row per change found (opened, closed, new, removed, time, instructor),
--   kept for alerts (e.g. a later Telegram bot that tells a student when a closed section opens).
-- Updates stop on their own when week 2 of the term starts (2027-01-17, Riyadh time); change
-- the date in save_sections() and in src/term.ts (SECTIONS_UNTIL) for a new term.

create table if not exists public.schedule_data (
  id text primary key default 'current' check (id = 'current'),
  term text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

create table if not exists public.section_changes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  course text not null check (char_length(course) <= 20),
  section text not null check (char_length(section) <= 20),
  kind text not null check (kind in ('opened', 'closed', 'new', 'removed', 'time', 'instructor')),
  old text check (char_length(old) <= 300),
  new text check (char_length(new) <= 300)
);
create index if not exists section_changes_section_idx on public.section_changes (section, at desc);
create index if not exists section_changes_time_idx on public.section_changes (at desc);

alter table public.schedule_data enable row level security;
alter table public.section_changes enable row level security;
revoke all on public.schedule_data, public.section_changes from anon, authenticated;
grant select on public.schedule_data, public.section_changes to authenticated;

drop policy if exists "schedule data approved read" on public.schedule_data;
create policy "schedule data approved read" on public.schedule_data for select to authenticated
  using (public.my_status() = 'approved');
drop policy if exists "section changes approved read" on public.section_changes;
create policy "section changes approved read" on public.section_changes for select to authenticated
  using (public.my_status() = 'approved');

-- Save a new copy of the sections plus the list of changes. Admins and reps only, never the
-- preview account, and only until week 2 of the term starts.
create or replace function public.save_sections(p_term text, p_data jsonb, p_changes jsonb)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare ts timestamptz := now();
begin
  if public.my_status() is distinct from 'approved' or coalesce(public.my_role()::text, '') not in ('admin', 'rep') then
    raise exception 'Only admins and reps can update sections';
  end if;
  if exists (select 1 from public.profiles p, public.settings s
             where p.id = auth.uid() and s.preview_email is not null and p.email = lower(s.preview_email)) then
    raise exception 'Preview account is read-only';
  end if;
  if ts >= timestamptz '2027-01-17 00:00:00+03' then
    raise exception 'Section updates stopped: week 2 of the term has started';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data -> 'courses') is distinct from 'array'
     or pg_column_size(p_data) > 1500000 then
    raise exception 'Bad section data';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 3000 then
    raise exception 'Bad change list';
  end if;

  insert into public.schedule_data (id, term, data, updated_at, updated_by)
  values ('current', left(p_term, 60), p_data, ts, auth.uid())
  on conflict (id) do update set term = excluded.term, data = excluded.data,
    updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  insert into public.section_changes (at, course, section, kind, old, new)
  select ts, left(c ->> 'course', 20), left(c ->> 'section', 20), c ->> 'kind',
         left(c ->> 'old', 300), left(c ->> 'new', 300)
    from jsonb_array_elements(p_changes) c
   where c ->> 'kind' in ('opened', 'closed', 'new', 'removed', 'time', 'instructor')
     and coalesce(c ->> 'course', '') <> '' and coalesce(c ->> 'section', '') <> '';
  return ts;
end $$;

revoke all on function public.save_sections(text, jsonb, jsonb) from public, anon;
grant execute on function public.save_sections(text, jsonb, jsonb) to authenticated;
