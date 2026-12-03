-- Site analytics for the admin dashboard (/admin/stats). Run once in the Supabase SQL editor.
-- Safe to run more than once. Free: everything stays in this database, no outside service.
--
-- What is recorded: one row per page opened by an approved student (page path, a random id for
-- the browser tab's visit, seconds the page was on screen). Nothing typed by the student.
-- Students cannot read or change rows; they write only through track_view() / track_time().
-- Only admins read, through admin_stats() (the preview account sees it with names hidden).

create table if not exists public.page_views (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id text not null check (char_length(session_id) between 8 and 64),
  path text not null check (char_length(path) between 1 and 120),
  kind text not null default 'view' check (kind in ('view', 'exam')),
  seconds int not null default 0 check (seconds between 0 and 1800),
  created_at timestamptz not null default now()
);
create index if not exists page_views_time_idx on public.page_views (created_at desc);
create index if not exists page_views_user_idx on public.page_views (user_id, created_at desc);

alter table public.page_views enable row level security;
revoke all on public.page_views from anon, authenticated;
grant select on public.page_views to authenticated;
drop policy if exists "page views admin read" on public.page_views;
create policy "page views admin read" on public.page_views for select to authenticated
  using (public.my_role() = 'admin');

-- record a page (or an exam start); returns the row id used by track_time()
create or replace function public.track_view(p_session text, p_path text, p_kind text default 'view')
returns bigint
language plpgsql security definer set search_path = public as $$
declare rid bigint;
begin
  if auth.uid() is null or public.my_status() is distinct from 'approved' then return null; end if;
  if exists (select 1 from public.profiles p, public.settings s
             where p.id = auth.uid() and s.preview_email is not null and p.email = lower(s.preview_email)) then
    return null;
  end if;
  -- simple flood guard: at most 600 rows per user per hour
  if (select count(*) from public.page_views where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 600 then
    return null;
  end if;
  insert into public.page_views (user_id, session_id, path, kind)
  values (auth.uid(), left(p_session, 64), left(p_path, 120), case when p_kind = 'exam' then 'exam' else 'view' end)
  returning id into rid;
  return rid;
end $$;

-- time on a page: only grows, capped at 30 minutes, own rows from the last day only
create or replace function public.track_time(p_id bigint, p_seconds int) returns void
language sql security definer set search_path = public as $$
  update public.page_views
     set seconds = least(1800, greatest(seconds, coalesce(p_seconds, 0)))
   where id = p_id and user_id = auth.uid() and created_at > now() - interval '1 day'
$$;

-- everything the dashboard shows, for the last p_days days
create or replace function public.admin_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
  masked boolean := false;
  out jsonb;
  n_ch int := 0;
  n_gr int := 0;
  special text[] := array['schedule', 'calendar', 'gpa', 'plan'];
begin
  if public.my_role() is distinct from 'admin' then
    if exists (select 1 from public.profiles p, public.settings s
               where p.id = auth.uid() and s.preview_email is not null and p.email = lower(s.preview_email)) then
      masked := true;
    else
      raise exception 'Admins only';
    end if;
  end if;

  if to_regclass('public.challenges') is not null then
    execute 'select count(*) from public.challenges where created_at >= $1' into n_ch using since;
  end if;
  if to_regclass('public.project_groups') is not null then
    execute 'select count(*) from public.project_groups where created_at >= $1' into n_gr using since;
  end if;

  select jsonb_build_object(
    'days', greatest(1, least(coalesce(p_days, 30), 365)),
    'totals', (
      select jsonb_build_object(
        'views', count(*) filter (where kind = 'view'),
        'sessions', count(distinct session_id),
        'users', count(distinct user_id),
        'seconds', coalesce(sum(seconds), 0),
        'exams', count(*) filter (where kind = 'exam'),
        'challenges', n_ch,
        'groups', n_gr,
        'students', (select count(*) from public.profiles where status = 'approved'),
        'pending', (select count(*) from public.profiles where status = 'pending'),
        'new_users', (select count(*) from public.profiles where created_at >= since))
      from public.page_views where created_at >= since),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('d', d, 'views', v, 'users', u, 'sessions', s) order by d)
      from (select (created_at at time zone 'Asia/Riyadh')::date as d, count(*) v,
                   count(distinct user_id) u, count(distinct session_id) s
            from public.page_views where created_at >= since and kind = 'view' group by 1) x), '[]'::jsonb),
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object('path', path, 'views', v, 'users', u, 'seconds', s) order by v desc)
      from (select path, count(*) v, count(distinct user_id) u, coalesce(sum(seconds), 0) s
            from public.page_views where created_at >= since and kind = 'view'
            group by path order by count(*) desc limit 25) x), '[]'::jsonb),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('w', w, 'n', n) order by w)
      from (select date_trunc('week', created_at at time zone 'Asia/Riyadh')::date w, count(*) n
            from public.profiles where created_at >= now() - interval '12 weeks' group by 1) x), '[]'::jsonb),
    'courses', coalesce((
      select jsonb_agg(jsonb_build_object('course', course_id, 'students', st, 'answers', an) order by an desc)
      from (select course_id, count(*) st, sum((select count(*) from jsonb_object_keys(data))) an
            from public.progress
            where course_id <> all (special) and jsonb_typeof(data) = 'object'
            group by course_id) x), '[]'::jsonb),
    'picks', coalesce((
      select jsonb_agg(jsonb_build_object('c', course_id, 'q', qid, 'a', a, 'n', n))
      from (select pr.course_id, e.key qid, (e.value->>'a')::int a, count(*) n
            from public.progress pr, jsonb_each(pr.data) e
            where pr.course_id <> all (special) and jsonb_typeof(pr.data) = 'object'
              and jsonb_typeof(e.value) = 'object' and (e.value->>'a') ~ '^[0-9]+$'
            group by 1, 2, 3) x), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(jsonb_build_object('name', nm, 'level', lv, 'sessions', s, 'seconds', sec, 'views', v, 'last', l) order by sec desc)
      from (select case when masked then coalesce(split_part(p.full_name, ' ', 1), '') || ' •••'
                        else coalesce(p.full_name, p.email) end nm,
                   p.level_id lv, count(distinct pv.session_id) s, coalesce(sum(pv.seconds), 0) sec,
                   count(*) v, max(pv.created_at) l
            from public.page_views pv join public.profiles p on p.id = pv.user_id
            where pv.created_at >= since
            group by p.id, p.full_name, p.email, p.level_id
            order by sum(pv.seconds) desc nulls last limit 100) x), '[]'::jsonb)
  ) into out;
  return out;
end $$;

revoke all on function public.track_view(text, text, text) from public, anon;
revoke all on function public.track_time(bigint, int) from public, anon;
revoke all on function public.admin_stats(int) from public, anon;
grant execute on function public.track_view(text, text, text) to authenticated;
grant execute on function public.track_time(bigint, int) to authenticated;
grant execute on function public.admin_stats(int) to authenticated;
