-- Ratings out of 100 instead of 1–5 stars. Run once in the Supabase SQL editor
-- (after upgrade-announcements-ratings.sql). Old star ratings are converted (x20).
alter table public.ratings drop constraint if exists ratings_stars_check;
update public.ratings set stars = stars * 20 where stars between 1 and 5;
alter table public.ratings add constraint ratings_stars_check check (stars between 10 and 100);
