-- Announcements (level reps) and anonymous ratings. Run once in the Supabase SQL editor.
-- Safe to run more than once.

-- the signed-in user's own level
create or replace function public.my_level() returns int
language sql stable security definer set search_path = public as
$$ select level_id from public.profiles where id = auth.uid() $$;

-- ---------------------------------------------------------------- announcements
-- level_id null = for every level (admins only)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  level_id int references public.levels(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  author_name text,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists announcements_level_idx on public.announcements (level_id, created_at desc);

-- author and time are set by the database, not by the browser
create or replace function public.stamp_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.author_id := auth.uid();
  new.author_name := (select full_name from public.profiles where id = auth.uid());
  new.created_at := now();
  return new;
end $$;
drop trigger if exists announcements_stamp on public.announcements;
create trigger announcements_stamp before insert on public.announcements
  for each row execute function public.stamp_announcement();

alter table public.announcements enable row level security;

drop policy if exists "announcements read" on public.announcements;
create policy "announcements read" on public.announcements for select to authenticated
  using (public.my_status() = 'approved' and (
    level_id is null or level_id = public.my_level() or level_id = public.my_rep_level()
    or public.my_role() = 'admin'));

drop policy if exists "announcements post" on public.announcements;
create policy "announcements post" on public.announcements for insert to authenticated
  with check (public.my_status() = 'approved' and (
    public.my_role() = 'admin'
    or (public.my_role() = 'rep' and level_id is not null and level_id = public.my_rep_level())));

drop policy if exists "announcements delete" on public.announcements;
create policy "announcements delete" on public.announcements for delete to authenticated
  using (public.my_role() = 'admin'
    or (public.my_role() = 'rep' and level_id is not null and level_id = public.my_rep_level()));

grant select, insert, delete on public.announcements to authenticated;

-- ---------------------------------------------------------------- ratings
-- One rating per student per course or instructor. Other students never see who wrote it:
-- the table is readable only by its writer; everyone else reads through the two functions below,
-- which do not return user ids.
create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('course', 'instructor')),
  target text not null check (char_length(target) between 1 and 80),
  stars int not null check (stars between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, kind, target)
);

alter table public.ratings enable row level security;

drop policy if exists "own ratings" on public.ratings;
create policy "own ratings" on public.ratings for all to authenticated
  using (user_id = auth.uid() and public.my_status() = 'approved')
  with check (user_id = auth.uid() and public.my_status() = 'approved');

-- admins can remove an abusive rating (they still do not see who wrote it in the site)
drop policy if exists "admin deletes ratings" on public.ratings;
create policy "admin deletes ratings" on public.ratings for delete to authenticated
  using (public.my_role() = 'admin');

grant select, insert, update, delete on public.ratings to authenticated;

-- averages for every rated course / instructor
create or replace function public.rating_summary()
returns table (kind text, target text, n bigint, avg_stars numeric)
language sql stable security definer set search_path = public as $$
  select r.kind, r.target, count(*), round(avg(r.stars), 1)
  from public.ratings r
  where public.my_status() = 'approved'
  group by r.kind, r.target
$$;

-- the written comments of one course / instructor, without names
create or replace function public.rating_comments(p_kind text, p_target text)
returns table (id uuid, stars int, comment text, created_on date, mine boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.stars, r.comment, r.created_at::date, r.user_id = auth.uid()
  from public.ratings r
  where public.my_status() = 'approved' and r.kind = p_kind and r.target = p_target and r.comment <> ''
  order by r.created_at desc
  limit 200
$$;

revoke all on function public.rating_summary() from public, anon;
revoke all on function public.rating_comments(text, text) from public, anon;
grant execute on function public.rating_summary() to authenticated;
grant execute on function public.rating_comments(text, text) to authenticated;
