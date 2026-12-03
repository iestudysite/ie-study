-- Head-to-head quiz challenges. Run once in the Supabase SQL editor. Safe to run more than once.
--
-- A student sets up a quiz from the question bank (course, part, number of questions, seconds per
-- question, how long the challenge stays open) and invites one classmate. The classmate gets a
-- notification on the site and accepts or declines. Both answer the same questions, each when it
-- suits them before the deadline. More correct answers wins; equal scores go to the faster one.
--
-- Every write goes through the functions below (no direct insert/update on the tables).
-- The answer key and each player's answers sit in tables nobody can read directly, so the
-- opponent's picks are shown only after you have played.

-- ---------------------------------------------------------------- tables
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles(id) on delete cascade,
  from_name text,
  to_id uuid not null references public.profiles(id) on delete cascade,
  to_name text,
  course text not null check (char_length(course) between 1 and 40),
  scope_label text not null default '' check (char_length(scope_label) <= 120),
  qids text[] not null check (cardinality(qids) between 3 and 40),
  seconds_per_q int not null check (seconds_per_q between 10 and 180),
  message text not null default '' check (char_length(message) <= 200),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  play_by timestamptz not null,
  answered_at timestamptz,
  from_started_at timestamptz,
  from_finished_at timestamptz,
  from_correct int not null default 0,
  from_answered int not null default 0,
  to_started_at timestamptz,
  to_finished_at timestamptz,
  to_correct int not null default 0,
  to_answered int not null default 0,
  check (from_id <> to_id)
);
create index if not exists challenges_from_idx on public.challenges (from_id, created_at desc);
create index if not exists challenges_to_idx on public.challenges (to_id, created_at desc);

-- the answer key (option index per question), never readable from the site
create table if not exists public.challenge_keys (
  challenge_id uuid primary key references public.challenges(id) on delete cascade,
  qkey smallint[] not null
);

-- each player's picks (-1 = not answered), read only through challenge_review()
create table if not exists public.challenge_answers (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  answers smallint[] not null,
  primary key (challenge_id, user_id)
);

-- ---------------------------------------------------------------- people to challenge
-- Approved students by name (or the caller's level when the search is empty).
create or replace function public.challenge_people(p_q text)
returns table (id uuid, full_name text, level_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, l.name
  from public.profiles p
  left join public.levels l on l.id = p.level_id
  left join public.settings s on true
  where public.my_status() = 'approved'
    and p.status = 'approved'
    and p.id <> auth.uid()
    and p.full_name is not null
    and (s.preview_email is null or p.email <> lower(s.preview_email))
    and case when coalesce(trim(p_q), '') = ''
             then p.level_id = (select level_id from public.profiles where id = auth.uid())
             else p.full_name ilike '%' || replace(replace(trim(p_q), '%', ''), '_', '') || '%' end
  order by p.full_name
  limit 40
$$;

-- ---------------------------------------------------------------- create
create or replace function public.create_challenge(
  p_to uuid, p_course text, p_scope text, p_qids text[], p_key smallint[],
  p_seconds int, p_hours numeric, p_message text default ''
) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; open_count int;
begin
  if public.my_status() is distinct from 'approved' then raise exception 'Not allowed'; end if;
  if p_to = auth.uid() then raise exception 'You cannot challenge yourself'; end if;
  if (select status from public.profiles where id = p_to) is distinct from 'approved' then
    raise exception 'Student not found';
  end if;
  if cardinality(p_qids) <> cardinality(p_key) then raise exception 'Bad question list'; end if;
  if exists (select 1 from unnest(p_key) k where k < 0 or k > 7) then raise exception 'Bad question list'; end if;
  select count(*) into open_count from public.challenges
    where from_id = auth.uid() and status <> 'declined' and play_by > now();
  if open_count >= 10 then raise exception 'You already have 10 open challenges. Wait for some to finish.'; end if;

  insert into public.challenges (from_id, from_name, to_id, to_name, course, scope_label, qids,
                                 seconds_per_q, message, play_by)
  values (auth.uid(),
          (select full_name from public.profiles where id = auth.uid()),
          p_to,
          (select full_name from public.profiles where id = p_to),
          p_course, left(coalesce(p_scope, ''), 120), p_qids,
          p_seconds, left(coalesce(trim(p_message), ''), 200),
          now() + make_interval(mins => greatest(15, least(7 * 24 * 60, round(p_hours * 60)::int))))
  returning id into cid;
  insert into public.challenge_keys (challenge_id, qkey) values (cid, p_key);
  return cid;
end $$;

-- ---------------------------------------------------------------- accept / decline
create or replace function public.answer_challenge(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c public.challenges;
begin
  select * into c from public.challenges where id = p_id for update;
  if c.id is null or c.to_id <> auth.uid() then raise exception 'Challenge not found'; end if;
  if c.status <> 'pending' then return; end if;
  if c.play_by <= now() then raise exception 'This challenge has expired'; end if;
  update public.challenges
     set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now()
   where id = p_id;
end $$;

-- ---------------------------------------------------------------- play
-- Starts the caller's run (or returns the run already started, so a reload keeps the clock).
create or replace function public.start_challenge(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare c public.challenges; me_from boolean; started timestamptz;
begin
  select * into c from public.challenges where id = p_id for update;
  if c.id is null or auth.uid() not in (c.from_id, c.to_id) then raise exception 'Challenge not found'; end if;
  me_from := c.from_id = auth.uid();
  started := case when me_from then c.from_started_at else c.to_started_at end;
  if started is not null then return started; end if;
  if c.status = 'declined' then raise exception 'This challenge was declined'; end if;
  if not me_from and c.status <> 'accepted' then raise exception 'Accept the challenge first'; end if;
  if c.play_by <= now() then raise exception 'This challenge has expired'; end if;
  if me_from then
    update public.challenges set from_started_at = now() where id = p_id;
  else
    update public.challenges set to_started_at = now() where id = p_id;
  end if;
  insert into public.challenge_answers (challenge_id, user_id, answers)
  values (p_id, auth.uid(), array_fill(-1::smallint, array[cardinality(c.qids)]))
  on conflict do nothing;
  return now();
end $$;

-- Saves the caller's picks (called after every answer); p_finish ends the run.
-- Picks sent after the time is up (plus a short grace for slow networks) are ignored.
create or replace function public.save_challenge(p_id uuid, p_answers smallint[], p_finish boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare c public.challenges; me_from boolean; started timestamptz; finished timestamptz;
        ends timestamptz; k smallint[]; n_correct int; n_answered int;
begin
  select * into c from public.challenges where id = p_id for update;
  if c.id is null or auth.uid() not in (c.from_id, c.to_id) then raise exception 'Challenge not found'; end if;
  me_from := c.from_id = auth.uid();
  started := case when me_from then c.from_started_at else c.to_started_at end;
  finished := case when me_from then c.from_finished_at else c.to_finished_at end;
  if started is null then raise exception 'Start the challenge first'; end if;
  if finished is not null then return; end if;
  ends := started + make_interval(secs => c.seconds_per_q * cardinality(c.qids));

  if now() <= ends + interval '20 seconds' then
    if cardinality(p_answers) <> cardinality(c.qids)
       or exists (select 1 from unnest(p_answers) a where a < -1 or a > 7) then
      raise exception 'Bad answers';
    end if;
    update public.challenge_answers set answers = p_answers
     where challenge_id = p_id and user_id = auth.uid();
    select qkey into k from public.challenge_keys where challenge_id = p_id;
    select count(*) filter (where p_answers[i] = k[i]), count(*) filter (where p_answers[i] >= 0)
      into n_correct, n_answered
      from generate_subscripts(p_answers, 1) i;
    if me_from then
      update public.challenges set from_correct = n_correct, from_answered = n_answered where id = p_id;
    else
      update public.challenges set to_correct = n_correct, to_answered = n_answered where id = p_id;
    end if;
  end if;

  if p_finish or now() > ends then
    if me_from then
      update public.challenges set from_finished_at = least(now(), ends) where id = p_id;
    else
      update public.challenges set to_finished_at = least(now(), ends) where id = p_id;
    end if;
  end if;
end $$;

-- Both players' picks: your own always; the opponent's once your run is over or the deadline passed.
create or replace function public.challenge_review(p_id uuid)
returns table (user_id uuid, answers smallint[])
language plpgsql stable security definer set search_path = public as $$
declare c public.challenges; me_from boolean; started timestamptz; finished timestamptz; open_view boolean;
begin
  select * into c from public.challenges where id = p_id;
  if c.id is null or auth.uid() not in (c.from_id, c.to_id) then return; end if;
  me_from := c.from_id = auth.uid();
  started := case when me_from then c.from_started_at else c.to_started_at end;
  finished := case when me_from then c.from_finished_at else c.to_finished_at end;
  open_view := finished is not null
    or (started is not null and now() > started + make_interval(secs => c.seconds_per_q * cardinality(c.qids)))
    or now() > c.play_by;
  return query
    select a.user_id, a.answers from public.challenge_answers a
     where a.challenge_id = p_id and (a.user_id = auth.uid() or open_view);
end $$;

-- ---------------------------------------------------------------- row level security
alter table public.challenges enable row level security;
alter table public.challenge_keys enable row level security;
alter table public.challenge_answers enable row level security;

drop policy if exists "challenges read" on public.challenges;
create policy "challenges read" on public.challenges for select to authenticated
  using (auth.uid() in (from_id, to_id) and public.my_status() = 'approved');
-- the sender can withdraw a challenge the other student has not started; admins can remove any
drop policy if exists "challenges withdraw" on public.challenges;
create policy "challenges withdraw" on public.challenges for delete to authenticated
  using ((from_id = auth.uid() and to_started_at is null) or public.my_role() = 'admin');
-- no policies on challenge_keys / challenge_answers: only the functions above touch them

revoke all on public.challenge_keys, public.challenge_answers from anon, authenticated;
revoke insert, update on public.challenges from anon, authenticated;
grant select, delete on public.challenges to authenticated;

revoke all on function public.challenge_people(text) from public, anon;
revoke all on function public.create_challenge(uuid, text, text, text[], smallint[], int, numeric, text) from public, anon;
revoke all on function public.answer_challenge(uuid, boolean) from public, anon;
revoke all on function public.start_challenge(uuid) from public, anon;
revoke all on function public.save_challenge(uuid, smallint[], boolean) from public, anon;
revoke all on function public.challenge_review(uuid) from public, anon;
grant execute on function public.challenge_people(text) to authenticated;
grant execute on function public.create_challenge(uuid, text, text, text[], smallint[], int, numeric, text) to authenticated;
grant execute on function public.answer_challenge(uuid, boolean) to authenticated;
grant execute on function public.start_challenge(uuid) to authenticated;
grant execute on function public.save_challenge(uuid, smallint[], boolean) to authenticated;
grant execute on function public.challenge_review(uuid) to authenticated;

-- ---------------------------------------------------------------- live notifications (Realtime)
-- Sends new invites, accepts and finished runs to the two students' open pages. RLS above decides
-- who receives each change.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'challenges') then
    alter publication supabase_realtime add table public.challenges;
  end if;
end $$;

-- ---------------------------------------------------------------- preview account stays read-only
do $$
declare t text;
begin
  if to_regprocedure('public.block_preview_writes()') is not null then
    foreach t in array array['challenges', 'challenge_keys', 'challenge_answers'] loop
      execute format('drop trigger if exists %I on public.%I', t || '_no_preview', t);
      execute format('create trigger %I before insert or update or delete on public.%I
                      for each row execute function public.block_preview_writes()', t || '_no_preview', t);
    end loop;
  end if;
end $$;
