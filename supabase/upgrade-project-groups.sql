-- Course project groups. Run once in the Supabase SQL editor. Safe to run more than once.
--
-- A student opens a group for a course (title, size, description, optional chat link).
-- Others send a join request; the owner accepts or declines.
-- A student can also post "looking for a group" for a course; group owners send them an
-- invite, which they accept or decline. One group per student per course.

-- ---------------------------------------------------------------- tables
create table if not exists public.project_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  owner_name text,
  course text not null check (char_length(course) between 2 and 20),
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 600),
  size int not null default 4 check (size between 2 and 10),
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists project_groups_course_idx on public.project_groups (course, created_at desc);

create table if not exists public.project_group_members (
  group_id uuid not null references public.project_groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text,
  course text not null,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id),
  unique (user_id, course)
);

-- the group's chat link (e.g. a WhatsApp group), readable by members only
create table if not exists public.project_group_links (
  group_id uuid primary key references public.project_groups(id) on delete cascade,
  link text not null default '' check (char_length(link) <= 300)
);

-- pending join requests (kind 'join', sent by the student) and invites (kind 'invite', sent by the owner)
create table if not exists public.project_group_requests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.project_groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text,
  kind text not null check (kind in ('join', 'invite')),
  message text not null default '' check (char_length(message) <= 300),
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create index if not exists project_group_requests_user_idx on public.project_group_requests (user_id);

-- "looking for a group" posts
create table if not exists public.group_seekers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  user_name text,
  course text not null check (char_length(course) between 2 and 20),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, course)
);

-- ---------------------------------------------------------------- helpers
create or replace function public.is_group_owner(gid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.project_groups where id = gid and owner_id = auth.uid()) $$;

create or replace function public.is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.project_group_members where group_id = gid and user_id = auth.uid()) $$;

create or replace function public.group_member_count(gid uuid) returns int
language sql stable security definer set search_path = public as
$$ select count(*)::int from public.project_group_members where group_id = gid $$;

create or replace function public.has_group_for(uid uuid, c text) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.project_group_members where user_id = uid and course = c) $$;

-- ---------------------------------------------------------------- triggers
-- new group: owner and time come from the database; the owner becomes the first member
create or replace function public.stamp_project_group() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
    new.owner_name := (select full_name from public.profiles where id = auth.uid());
    new.created_at := now();
    new.course := upper(trim(new.course));
    if public.has_group_for(auth.uid(), new.course) then
      raise exception 'You are already in a group for %', new.course;
    end if;
  else
    -- owner, course and time never change
    new.owner_id := old.owner_id;
    new.owner_name := old.owner_name;
    new.course := old.course;
    new.created_at := old.created_at;
    if new.size < public.group_member_count(old.id) then
      raise exception 'The group already has more members than that';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists project_groups_stamp on public.project_groups;
create trigger project_groups_stamp before insert or update on public.project_groups
  for each row execute function public.stamp_project_group();

create or replace function public.project_group_add_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.project_group_members (group_id, user_id, name, course)
  values (new.id, new.owner_id, new.owner_name, new.course);
  delete from public.group_seekers where user_id = new.owner_id and course = new.course;
  delete from public.project_group_requests r using public.project_groups g
    where r.group_id = g.id and r.user_id = new.owner_id and g.course = new.course;
  return new;
end $$;
drop trigger if exists project_groups_owner on public.project_groups;
create trigger project_groups_owner after insert on public.project_groups
  for each row execute function public.project_group_add_owner();

-- requests: names and time come from the database, and the group must have room
create or replace function public.stamp_group_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare g public.project_groups;
begin
  select * into g from public.project_groups where id = new.group_id;
  if g.id is null then raise exception 'Group not found'; end if;
  if new.kind = 'join' then new.user_id := auth.uid(); end if;
  new.user_name := (select full_name from public.profiles where id = new.user_id);
  new.created_at := now();
  if (select status from public.profiles where id = new.user_id) is distinct from 'approved' then
    raise exception 'Student not found';
  end if;
  if not g.is_open or public.group_member_count(g.id) >= g.size then
    raise exception 'This group is full or closed';
  end if;
  if public.has_group_for(new.user_id, g.course) then
    raise exception 'Already in a group for %', g.course;
  end if;
  return new;
end $$;
drop trigger if exists project_group_requests_stamp on public.project_group_requests;
create trigger project_group_requests_stamp before insert on public.project_group_requests
  for each row execute function public.stamp_group_request();

create or replace function public.stamp_group_seeker() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.user_name := (select full_name from public.profiles where id = auth.uid());
  new.course := upper(trim(new.course));
  new.created_at := now();
  if public.has_group_for(auth.uid(), new.course) then
    raise exception 'You are already in a group for %', new.course;
  end if;
  return new;
end $$;
drop trigger if exists group_seekers_stamp on public.group_seekers;
create trigger group_seekers_stamp before insert or update on public.group_seekers
  for each row execute function public.stamp_group_seeker();

-- ---------------------------------------------------------------- accept
-- The owner accepts a join request, or the invited student accepts an invite.
-- Declining is a plain delete of the request.
create or replace function public.accept_group_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.project_group_requests; g public.project_groups;
begin
  if public.my_status() <> 'approved' then raise exception 'Not allowed'; end if;
  select * into r from public.project_group_requests where id = p_id for update;
  if r.id is null then raise exception 'This request no longer exists'; end if;
  select * into g from public.project_groups where id = r.group_id for update;
  if r.kind = 'join' and g.owner_id <> auth.uid() then raise exception 'Not allowed'; end if;
  if r.kind = 'invite' and r.user_id <> auth.uid() then raise exception 'Not allowed'; end if;
  if public.has_group_for(r.user_id, g.course) then
    delete from public.project_group_requests where id = r.id;
    raise exception 'Already in a group for %', g.course;
  end if;
  if not g.is_open or public.group_member_count(g.id) >= g.size then
    raise exception 'This group is full or closed';
  end if;

  insert into public.project_group_members (group_id, user_id, name, course)
  values (g.id, r.user_id, r.user_name, g.course);
  -- the student is placed: clear their other requests and their "looking" post for this course
  delete from public.project_group_requests q using public.project_groups pg
    where q.group_id = pg.id and q.user_id = r.user_id and pg.course = g.course;
  delete from public.group_seekers where user_id = r.user_id and course = g.course;
  -- a full group drops the requests still waiting
  if public.group_member_count(g.id) >= g.size then
    delete from public.project_group_requests where group_id = g.id;
  end if;
end $$;
revoke all on function public.accept_group_request(uuid) from public, anon;
grant execute on function public.accept_group_request(uuid) to authenticated;

-- ---------------------------------------------------------------- row level security
alter table public.project_groups enable row level security;
alter table public.project_group_members enable row level security;
alter table public.project_group_links enable row level security;
alter table public.project_group_requests enable row level security;
alter table public.group_seekers enable row level security;

drop policy if exists "groups read" on public.project_groups;
create policy "groups read" on public.project_groups for select to authenticated
  using (public.my_status() = 'approved');
drop policy if exists "groups create" on public.project_groups;
create policy "groups create" on public.project_groups for insert to authenticated
  with check (public.my_status() = 'approved' and owner_id = auth.uid());
drop policy if exists "groups edit" on public.project_groups;
create policy "groups edit" on public.project_groups for update to authenticated
  using (owner_id = auth.uid() and public.my_status() = 'approved')
  with check (owner_id = auth.uid());
drop policy if exists "groups delete" on public.project_groups;
create policy "groups delete" on public.project_groups for delete to authenticated
  using (owner_id = auth.uid() or public.my_role() = 'admin');

-- members are added only by the functions above; anyone approved sees who is in a group
drop policy if exists "members read" on public.project_group_members;
create policy "members read" on public.project_group_members for select to authenticated
  using (public.my_status() = 'approved');
drop policy if exists "members leave or remove" on public.project_group_members;
create policy "members leave or remove" on public.project_group_members for delete to authenticated
  using (
    (user_id = auth.uid() and not public.is_group_owner(group_id))
    or (public.is_group_owner(group_id) and user_id <> auth.uid())
    or public.my_role() = 'admin');

drop policy if exists "links read" on public.project_group_links;
create policy "links read" on public.project_group_links for select to authenticated
  using (public.is_group_member(group_id) or public.is_group_owner(group_id));
drop policy if exists "links write" on public.project_group_links;
create policy "links write" on public.project_group_links for all to authenticated
  using (public.is_group_owner(group_id)) with check (public.is_group_owner(group_id));

drop policy if exists "requests read" on public.project_group_requests;
create policy "requests read" on public.project_group_requests for select to authenticated
  using (user_id = auth.uid() or public.is_group_owner(group_id));
drop policy if exists "requests send" on public.project_group_requests;
create policy "requests send" on public.project_group_requests for insert to authenticated
  with check (public.my_status() = 'approved' and (
    (kind = 'join' and user_id = auth.uid() and not public.is_group_owner(group_id))
    or (kind = 'invite' and public.is_group_owner(group_id) and user_id <> auth.uid())));
-- either side can cancel or decline
drop policy if exists "requests remove" on public.project_group_requests;
create policy "requests remove" on public.project_group_requests for delete to authenticated
  using (user_id = auth.uid() or public.is_group_owner(group_id));

drop policy if exists "seekers read" on public.group_seekers;
create policy "seekers read" on public.group_seekers for select to authenticated
  using (public.my_status() = 'approved');
drop policy if exists "seekers own" on public.group_seekers;
create policy "seekers own" on public.group_seekers for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.my_status() = 'approved');
drop policy if exists "seekers admin delete" on public.group_seekers;
create policy "seekers admin delete" on public.group_seekers for delete to authenticated
  using (public.my_role() = 'admin');

grant select, insert, update, delete on public.project_groups to authenticated;
grant select, delete on public.project_group_members to authenticated;
grant select, insert, update, delete on public.project_group_links to authenticated;
grant select, insert, delete on public.project_group_requests to authenticated;
grant select, insert, update, delete on public.group_seekers to authenticated;

revoke all on function public.is_group_owner(uuid) from public, anon;
revoke all on function public.is_group_member(uuid) from public, anon;
revoke all on function public.group_member_count(uuid) from public, anon;
revoke all on function public.has_group_for(uuid, text) from public, anon;
grant execute on function public.is_group_owner(uuid) to authenticated;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.group_member_count(uuid) to authenticated;
grant execute on function public.has_group_for(uuid, text) to authenticated;

-- ---------------------------------------------------------------- preview account stays read-only
do $$
declare t text;
begin
  if to_regprocedure('public.block_preview_writes()') is not null then
    foreach t in array array['project_groups', 'project_group_members', 'project_group_links',
                             'project_group_requests', 'group_seekers'] loop
      execute format('drop trigger if exists %I on public.%I', t || '_no_preview', t);
      execute format('create trigger %I before insert or update or delete on public.%I
                      for each row execute function public.block_preview_writes()', t || '_no_preview', t);
    end loop;
  end if;
end $$;
