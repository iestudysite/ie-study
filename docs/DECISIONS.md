# Decisions

## Scope of the prototype
- One course (IE 251) and one cohort (about 100 students), tested first with 5–10 students and one level representative.
- Hosted on the free `*.pages.dev` address until the prototype is approved.

## Features (in scope)
- Course → exam group (Mid 1, Mid 2, Final) → lecture.
- Question types: True/False, MCQ (auto-checked), Essay and Problems (show answer, mark done).
- Tags: source exams, "Final" (came in a final), "repeated" (2+ sources), "see notes" (flag).
- Arabic explanation toggle.
- Exam mode: random T/F first, then MCQ, timer; per course or exam group; option "finals only".
- Review mistakes, weak points by topic, search across courses.
- Progress saved to the account (sync across devices).
- "Not in the slides" group kept separate and excluded from exam mode and lists.

Out of scope for now: generated practice questions, cheat sheets, flashcards, payments.

## Sign-up and access (3 gates)
1. University email only. Sign-up with email + one-time code (email OTP) to prove ownership.
   Allowed domain stored in `settings.allowed_email_domain` (to confirm: `student.ksu.edu.sa`).
2. Student then sets a password, mobile number and current level → status `pending`.
   The representative of that level approves or rejects.
3. Site is closed: every page needs an approved session; `noindex` meta + robots.txt.

After approval: email + password, session persisted (stay signed in).
Start of each term: student updates their level; no new approval needed.

## Roles
- student: use the site.
- rep: approve/reject pending students of their own level only; sees their name, email, mobile.
- admin: everything (accounts, levels, reps, block accounts).
- editor (later): add/edit course content.

## Privacy
Mobile numbers visible only to the student, their level rep and admins.

## Email sending
Built-in Supabase email is enough for testing. Before a full cohort signs up, configure custom
SMTP (e.g. Resend) and stagger sign-ups by level to stay within daily limits.
