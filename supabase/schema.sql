-- IE Study – database schema (Supabase / Postgres). Run once in the SQL editor.
-- Review with Claude Code before applying; adjust the allowed email domain in `settings`.

create type public.user_role as enum ('student', 'rep', 'admin', 'editor');
create type public.account_status as enum ('pending', 'approved', 'rejected', 'blocked');

-- single-row settings
create table public.settings (
  id boolean primary key default true check (id),
  allowed_email_domain text not null default 'student.ksu.edu.sa',
  term_started_at date               -- students whose level is older than this are asked to update it
);
insert into public.settings default values;

create table public.levels (
  id int primary key,               -- e.g. 5, 6, 7
  name text not null                -- 'Level 5'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  phone text,
  level_id int references public.levels(id),
  level_updated_at timestamptz,                         -- last time the student set or confirmed their level
  role public.user_role not null default 'student',
  status public.account_status not null default 'pending',
  rep_level_id int references public.levels(id),      -- set for reps: the level they approve
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

-- one row per (user, course); data = {"<question id>": {"a": <chosen option>} | {"d": 1}, ...}
create table public.progress (
  user_id uuid references public.profiles(id) on delete cascade,
  course_id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

-- helpers (security definer so policies can read the caller's own row without recursion)
create or replace function public.my_role() returns public.user_role
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.my_status() returns public.account_status
language sql stable security definer set search_path = public as
$$ select status from public.profiles where id = auth.uid() $$;

create or replace function public.my_rep_level() returns int
language sql stable security definer set search_path = public as
$$ select rep_level_id from public.profiles where id = auth.uid() and role = 'rep' $$;

-- create profile on sign-up, only for the allowed domain
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare dom text;
begin
  select allowed_email_domain into dom from public.settings;
  if lower(split_part(new.email, '@', 2)) <> lower(dom) then
    raise exception 'Only % emails can register', dom;
  end if;
  insert into public.profiles (id, email) values (new.id, lower(new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- students may edit only their name, phone and level; reps may change status of their level only
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- SQL editor / server-side calls have no signed-in user: allow (owner context)
  if auth.uid() is null then return new; end if;
  if public.my_role() = 'admin' then return new; end if;
  if new.role <> old.role or new.rep_level_id is distinct from old.rep_level_id
     or new.email <> old.email then
    raise exception 'Not allowed';
  end if;
  if auth.uid() = old.id then
    if new.status <> old.status or new.approved_by is distinct from old.approved_by
       or new.approved_at is distinct from old.approved_at then
      raise exception 'Not allowed';
    end if;
    return new;
  end if;
  if public.my_role() = 'rep' and old.level_id = public.my_rep_level() then
    if new.status not in ('approved', 'rejected') or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone or new.level_id is distinct from old.level_id then
      raise exception 'Reps can only approve or reject';
    end if;
    new.approved_by := auth.uid(); new.approved_at := now();
    return new;
  end if;
  raise exception 'Not allowed';
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- RLS
alter table public.settings enable row level security;
alter table public.levels enable row level security;
alter table public.profiles enable row level security;
alter table public.progress enable row level security;

create policy "levels readable by signed-in users" on public.levels for select to authenticated using (true);
create policy "levels admin" on public.levels for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "settings readable by signed-in users" on public.settings for select to authenticated using (true);
create policy "settings admin" on public.settings for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

create policy "own profile read" on public.profiles for select to authenticated using (id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "rep reads own level" on public.profiles for select to authenticated using (public.my_role() = 'rep' and level_id = public.my_rep_level());
create policy "rep updates own level" on public.profiles for update to authenticated using (public.my_role() = 'rep' and level_id = public.my_rep_level() and id <> auth.uid());
create policy "admin all profiles" on public.profiles for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

create policy "own progress" on public.progress for all to authenticated
  using (user_id = auth.uid() and public.my_status() = 'approved')
  with check (user_id = auth.uid() and public.my_status() = 'approved');

-- table privileges (newer Supabase projects do not grant these automatically; RLS still decides rows)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.levels, public.settings to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.progress to authenticated;

-- seed levels (edit as needed)
insert into public.levels (id, name) values (5, 'Level 5'), (6, 'Level 6'), (7, 'Level 7');
-- After your own first sign-up, make yourself admin in the SQL editor:
--   update public.profiles set role = 'admin', status = 'approved' where email = '<your email>';
-- (the guard trigger allows this because the SQL editor has no signed-in user)

-- Announcements and ratings: run supabase/upgrade-announcements-ratings.sql after this file.
