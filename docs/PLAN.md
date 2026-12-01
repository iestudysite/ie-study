# Build plan – one Claude Code session per step

Start each step in a NEW session. Paste the prompt, review the result, commit.

## Session 1 – Skeleton and content
> Read CLAUDE.md, docs/DECISIONS.md and content/FORMAT.md. Create a Vite + React + TypeScript app
> in this repo. Load content/ie251/*.json at build time. Pages: Home (course list), Course
> (Mid 1 / Mid 2 / Final tabs → lectures, plus "Not in the slides" as a separate section),
> Lecture (tabs per question type; T/F and MCQ checked instantly; essay/problem "show answer";
> Arabic toggle; tags for sources, Final, flag). Progress in localStorage for now.
> Add public/robots.txt (Disallow: /) and a noindex meta. Match the layout link in CLAUDE.md.
> Run npm run build and fix errors.

## Session 2 – Study tools
> Add exam mode (scope: course, exam group or lecture; T/F first then MCQ; timer; "finals only"
> option; excludes the extra group), review mistakes, weak points by topic, final-questions list,
> repeated-questions list, and search across all content.

## Session 3 – Supabase and sign-up
Before: in Supabase run supabase/schema.sql in the SQL editor; Authentication → Providers → Email
(enable email OTP + password); copy Project URL and anon key into .env.local.
> Add Supabase auth: sign-up with university email + OTP code, then set password, mobile and level
> (profiles row). Status screen "Waiting for approval" for pending users. Sign-in with email +
> password, persistent session. Every route except auth pages requires an approved profile.

## Session 4 – Representative and admin
> Add a rep page (pending students of their level: name, email, mobile, approve/reject, counts)
> and an admin page (all accounts, set role/rep level, block). Respect RLS; no service key.
> Make the student "update my level" prompt at the start of a term.

## Session 5 – Progress sync
> Move progress from localStorage to the progress table (one row per user and course, JSON data),
> merge local progress on first sign-in, debounce saves.

## Session 6 – Deploy
> Prepare for Cloudflare Pages: build command npm run build, output dist, env vars
> VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Add the site URL to Supabase redirect URLs.
Then in Cloudflare: Workers & Pages → Create → Pages → connect the GitHub repo.

## Session 7 – Pilot fixes
Test with 5–10 students and one rep; fix what they report in small sessions.
