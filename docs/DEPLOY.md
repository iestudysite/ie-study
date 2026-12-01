# Deploy: Supabase + Cloudflare Pages

Arabic step-by-step version: `ابدأ_هنا.md`.

## 1. Supabase (once)
1. Create a project. Region close to the students (e.g. Frankfurt or Mumbai).
2. **SQL Editor** → New query → paste `supabase/schema.sql` → Run.
   (Database made before session 4? Run `supabase/upgrade-session4.sql` instead of re-running the schema.)
3. **Authentication → Sign In / Providers → Email**: Email provider on, "Confirm email" on.
   Under **Authentication → Sign In / Providers → User Signups**, "Allow new users to sign up" on.
4. **Authentication → Emails → Templates**: in **Confirm signup** and **Magic Link**, put the code in
   the message, e.g. `<p>Your IE Study code: <b>{{ .Token }}</b></p>`, and **remove the link**
   (`{{ .ConfirmationURL }}`). University mail (Microsoft 365) opens links to scan them, which uses up
   the code before the student types it, so the site then says "wrong or expired".
   Also check **Authentication → Sign In / Providers → Email → Email OTP Length** (the site accepts 6–10 digits).
5. **Authentication → URL Configuration**: Site URL = the Pages URL (e.g. `https://ie-study.pages.dev`);
   Redirect URLs: add `https://ie-study.pages.dev/**` and `http://localhost:5173/**`.
6. Copy the **Project URL** and the **anon / publishable key** (top **Connect** button, or
   **Project Settings → API Keys** / **Data API**). Never use the `service_role` / secret key.
7. The built-in email sender allows only a few emails per hour. Before more than a handful of students
   sign up, set **Authentication → Emails → SMTP Settings** to a real sender (e.g. Resend).

## 2. Local
`.env.local` (git-ignored):
```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon or publishable key>
```
`npm run dev`. Without these the dev server opens without sign-in (banner shown); a production build
shows "Site not set up yet".

## 3. Cloudflare Pages
1. **Workers & Pages → Create application → Pages → Import an existing Git repository**; connect GitHub,
   pick `iestudysite/ie-study`, branch `main`.
2. Build settings: Framework preset **React (Vite)** (or None), Build command `npm run build`,
   Build output directory `dist`.
3. **Environment variables (Production and Preview)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
   They are read at build time, so after changing them use **Deployments → Retry deployment**.
4. Save and Deploy. Each push to `main` redeploys.

`public/_redirects` sends every path to `index.html` (React router); `public/_headers` adds
`noindex`, no-framing and long cache for `/assets/*`. `.node-version` pins Node 22.

## 4. First admin and rep
1. Sign up on the site with your own university email (code → password, mobile, level).
2. SQL Editor:
   `update public.profiles set role = 'admin', status = 'approved' where email = '<your email>';`
3. Reload the site → **Admin** button on Home. For each level rep: set Role = Level rep and
   "Approves level". Their waiting students then show on their **Requests** page.

## Known limit
Question content is bundled into the site's JavaScript. Sign-in hides the pages, but someone with
the site address could still download the JS file. Fine for the pilot; for stronger protection put the
site behind Cloudflare Access or move content into Supabase Storage with RLS.
