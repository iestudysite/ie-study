-- Run if the site shows "permission denied" or an empty level list. Safe to run more than once.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.levels, public.settings to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.progress to authenticated;
insert into public.levels (id, name) values
  (3,'Level 3'),(4,'Level 4'),(5,'Level 5'),(6,'Level 6'),
  (7,'Level 7'),(8,'Level 8'),(9,'Level 9'),(10,'Level 10')
on conflict (id) do nothing;
