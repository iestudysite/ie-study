# IE Study – project guide for Claude Code

A study platform for Industrial Engineering students: past exam questions with answers and
explanations (English + Arabic), organised by course → exam (Mid 1 / Mid 2 / Final) → lecture.
Access is limited to approved IE students.

Read `docs/DECISIONS.md` before changing architecture. Follow `docs/PLAN.md` for build order.

## Stack
- Frontend: Vite + React + TypeScript, plain CSS (no UI framework). Mobile-first.
- Hosting: Cloudflare Pages (static build, `npm run build` → `dist/`).
- Auth + database: Supabase (Postgres, Row Level Security). Client uses only the **anon** key.
- Content: JSON files in `content/<course>/` (bundled at build time). Not in the database.

## Folders
- `content/<course>/course.json` – course, exam groups, lecture list.
- `content/<course>/<lecture>.json` – lecture questions. Format: `content/FORMAT.md`.
- `content/<course>/img/` – figures referenced from question HTML as `img/<file>`.
- `supabase/schema.sql` – tables, RLS policies, triggers. Apply in Supabase SQL editor.
- `src/` – app code (create in session 1).
- `src/data/schedule-*.json` – term sections for the schedule builder, copied from Edugate's guest
  "offered courses" page (IEDN, Riyadh male). Refresh each term. `src/data/instructor-emails.json`
  maps Edugate instructor names to emails from the IE department staff page.
  A student's saved schedule is stored as the `progress` row with `course_id = 'schedule'`.
  Live sections: Edugate refuses servers outside Saudi (GitHub Actions times out), so admins/reps refresh
  from their own browser: `/admin/sections` (`src/pages/AdminSections.tsx`) gives a bookmark that loads
  `public/edugate-sync.js` on Edugate, reads the IEDN list + section details lightly, and posts them back;
  `src/sections.ts` merges (existing sections keep their place, gone ones stay as `gone`), shows the diff,
  saves via `save_sections()` into table `schedule_data` and logs `section_changes`. The app applies the
  newest copy onto the bundled JSON. Updates stop at week 2 (`SECTIONS_UNTIL` in `src/term.ts` + the SQL).
  SQL: `supabase/upgrade-live-sections.sql`.
- `src/term.ts`: KSU term dates (start, Eid breaks, finals) for the study-week badge on home; refresh
  with the schedule data each term (source dar.ksu.edu.sa/en/current).
- `/calendar` (`src/calendar.ts`) shows final exams of the saved schedule plus the student's own
  tasks, stored as the `progress` row with `course_id = 'calendar'` (`{ t: Task[] }`).
- `/gpa` (`src/gpa.ts`, row `course_id = 'gpa'`), `/plan` (`src/plan.ts`, IE plan 1440 H with
  prerequisites, row `course_id = 'plan'`; "Plan my way to graduation" = `src/planner.ts` +
  `src/components/GradPlanner.tsx`, options/pins saved in the same row as `g`; summer terms hold only
  MATH/GE courses (no IE course runs in summer), max 20 h/term, 8 h in summer), `/settings` (theme on device only, resets delete rows).
- `/news` (table `announcements`) and `/ratings` (table `ratings`, read by others only through
  `rating_summary()` / `rating_comments()` so writers stay anonymous). SQL:
  `supabase/upgrade-announcements-ratings.sql`, then `supabase/upgrade-ratings-100.sql` (scores 10–100;
  the `stars` column keeps its name, values ≤5 are old star ratings shown ×20). Only IE courses and
  instructors of IE sections are rateable.
- `/groups` (`src/pages/Groups.tsx`, `src/groups.ts`): course project groups. Owner opens a group, others
  send join requests; students post "looking for a group" and owners invite them. One group per student
  per course. Accepting goes through `accept_group_request()`. SQL: `supabase/upgrade-project-groups.sql`.
- `/challenge` (`src/pages/Challenges.tsx`, `src/pages/ChallengePlay.tsx`, store `src/challenge.ts`): 1 v 1
  quiz challenges. The inviter picks course/part/count/seconds/window; both answer the same T/F + MCQ
  questions before `play_by`; more correct wins, then the faster run. All writes go through RPCs
  (`create_challenge`, `answer_challenge`, `start_challenge`, `save_challenge`); the answer key and picks
  are in tables with no client access (`challenge_review()` reveals picks after you play). New invites and
  results arrive live via Supabase Realtime (toast + home bell). SQL: `supabase/upgrade-challenges.sql`.
- Analytics + `/admin/stats` (`src/analytics.ts`, `src/pages/AdminStats.tsx`): free, in Supabase table
  `page_views` written only via `track_view()`/`track_time()`, read only via `admin_stats()` (admins).
  SQL: `supabase/upgrade-analytics.sql`.
- `/drive` (`src/pages/Drive.tsx`): "coming soon" until the IE Drive folder owner agrees; later embeds a
  public shared folder.
- Help bot (`src/components/HelpBot.tsx`, logic `src/bot.ts`): free, runs in the browser, no AI API.
  Answers in Arabic from `src/data/bot-faq.json` (edit to add Q&A) plus live data: exam dates,
  instructors, prerequisites, question-bank search. Shown on every approved page.
- Preview account (`supabase/preview-account.sql`): the email in `settings.preview_email` signs in
  with a password, opens every page incl. Admin/Requests (masked data via `preview_profiles()`),
  and every write is refused by the `*_no_preview` triggers. Client flag: `useAuth().preview`.

## Rules
- Do not set a long `immutable` cache on `/assets/*` in `public/_headers`: the SPA fallback can
  answer an asset URL with index.html during a deploy, and browsers would keep that copy
  (happened on 2026-12-02, site showed unstyled). Pages' default revalidation is used instead.
- Never commit secrets. `.env.local` holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
  and is git-ignored. The `service_role` key and DB password are never used in this repo.
- Every table has RLS enabled. Security lives in policies, not in the UI.
- Students may not change their own `role`, `status` or approval fields (enforced by trigger).
- Question HTML in content files is trusted (written by editors), but anything typed by users
  is rendered as text, never as HTML.
- Keep progress compact: one row per (user, course) with a JSON object, not one row per answer.
- UI language English; Arabic explanations shown with a toggle (`dir="rtl"` on Arabic blocks).
- Questions in the `extra` group ("Not in the slides") are excluded from exam mode, the final
  list, repeated list and stats.
- Small, focused changes. Run `npm run build` before committing.

## Design
Layout reference (7 phone screens): https://claude.ai/artifact/EdmxwWVwV7fNvtd27vyURE
Colours (redesign 2026-12-03): navy #13254B / #1B3A6B and sandy yellow #D9A93F as the palette, cream
ground #F7F2E6; dark mode is navy ground with sand as the accent (tokens at the top of `src/styles.css`,
use `--on-accent` for text on accent). Purple #6B21A8 tag for Final questions, amber #B45309 warnings.
Fonts: Plus Jakarta Sans (text), Outfit (headings), Readex Pro (Arabic). Thmanyah's font was wanted but
its licence forbids hosting the files, so it is not used. Help bot plays a ~23 s motion intro once per browser session (head close-up, then a tour) (`src/components/BotIntro.tsx`).
Animations ignore the OS reduced-motion flag (Windows sets it when "Animation effects" is off) and
are switched off in Settings instead (`src/motion.ts`, `:root[data-motion=off]` rules in CSS).
Home: news ticker, search in the header, greeting hero with the saved week timetable, next lecture and study week (grows on hover),
"Coming up" card with the nearest three exams/tasks, square tiles two per row (`src/pages/Home.tsx`, illustrations in `src/components/Art.tsx`).
