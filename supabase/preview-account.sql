-- Read-only preview account (for someone who reviews the site). Run once in the Supabase SQL editor.
-- Then: Authentication -> Users -> Add user -> Create new user, email preview@ie-study.pages.dev,
-- a password you choose, tick "Auto Confirm User".
-- Turn it off:  update public.profiles set status = 'blocked'  where email = 'preview@ie-study.pages.dev';
-- Turn it on:   update public.profiles set status = 'approved' where email = 'preview@ie-study.pages.dev';
-- Safe to run more than once.

alter table public.settings add column if not exists preview_email text;
update public.settings set preview_email = 'preview@ie-study.pages.dev';

-- true when the signed-in user is the preview account
create or replace function public.is_preview() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p, public.settings s
    where p.id = auth.uid() and s.preview_email is not null and p.email = lower(s.preview_email))
$$;
grant execute on function public.is_preview() to authenticated;

-- sign-up: the preview email may register (not a university email) and is approved at once
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare dom text; prev text;
begin
  select allowed_email_domain, preview_email into dom, prev from public.settings;
  if prev is not null and lower(new.email) = lower(prev) then
    insert into public.profiles (id, email, full_name, phone, level_id, level_updated_at, status, approved_at)
    values (new.id, lower(new.email), 'Preview (read-only)', '-',
            (select coalesce(max(id) filter (where id = 5), min(id)) from public.levels), now(), 'approved', now());
    return new;
  end if;
  if lower(split_part(new.email, '@', 2)) <> lower(dom) then
    raise exception 'Only % emails can register', dom;
  end if;
  insert into public.profiles (id, email) values (new.id, lower(new.email));
  return new;
end $$;

-- the preview account can never change anything, whatever the page tries
create or replace function public.block_preview_writes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_preview() then
    raise exception 'Preview account is read-only';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'progress', 'levels', 'settings', 'announcements', 'ratings'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_no_preview', t);
      execute format('create trigger %I before insert or update or delete on public.%I
                      for each row execute function public.block_preview_writes()', t || '_no_preview', t);
    end if;
  end loop;
end $$;

-- what the preview account sees on the Admin and Requests pages: every account,
-- with email, mobile and surname hidden
create or replace function public.preview_profiles()
returns table (id uuid, email text, full_name text, phone text, level_id int, level_updated_at timestamptz,
               role public.user_role, status public.account_status, rep_level_id int,
               approved_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id,
         left(p.email, 1) || '•••@' || split_part(p.email, '@', 2),
         case when p.full_name is null then null else split_part(p.full_name, ' ', 1) || ' •••' end,
         case when p.phone is null then null else '05•• ••• •••' end,
         p.level_id, p.level_updated_at, p.role, p.status, p.rep_level_id, p.approved_at, p.created_at
  from public.profiles p
  where public.is_preview() and public.my_status() = 'approved'
  order by p.created_at desc
$$;
revoke all on function public.preview_profiles() from public, anon;
grant execute on function public.preview_profiles() to authenticated;

-- the preview account reads announcements of every level
do $$
begin
  if to_regclass('public.announcements') is not null then
    drop policy if exists "announcements read" on public.announcements;
    create policy "announcements read" on public.announcements for select to authenticated
      using (public.my_status() = 'approved' and (
        level_id is null or level_id = public.my_level() or level_id = public.my_rep_level()
        or public.my_role() = 'admin' or public.is_preview()));
  end if;
end $$;
