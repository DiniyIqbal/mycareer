# mycareer

Applicant tracking system (ATS) for small and mid-size organisations: post a job once, receive every application in one pipeline, and keep candidates informed automatically.

**Stack:** Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, RLS) · Resend

## Decisions (2026-11-26)

| Topic | Decision |
|---|---|
| Tenancy | Multi-tenant from day one. Every row has `org_id`; child tables use composite `(org_id, id)` foreign keys. |
| Public pages | Next.js server-rendered careers pages with Google Jobs `JobPosting` JSON-LD, cached with `use cache`. |
| Email | Gmail SMTP for testing now, Resend for production. Switch with `EMAIL_PROVIDER`; app code only calls `sendEmail()` in `src/lib/email`. |
| Resume formats | PDF and DOCX. DOCX is converted to PDF server-side for the in-app viewer. |
| Status emails in MVP | Yes: minimal stage-change automations (Interview, Offer, Rejected after 48h). Moving a candidate again cancels pending automated emails. |
| Quiet hours | Automated messages respect 8am–9pm candidate local time; the application confirmation is transactional and exempt. |

## Getting started

```bash
cp .env.example .env.local   # fill in Supabase + Resend keys
npm install
npx supabase link --project-ref <ref>
npx supabase db push --remote   # applies supabase/migrations (CLI v3 defaults to a local stack)
npm run dev
```

In Supabase Auth → URL Configuration, set Site URL to `http://localhost:3000` and add `http://localhost:3000/**` to Redirect URLs. The default email templates work; custom ones may link to
`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run email:test -- you@example.com` | Sends one test email with the Gmail settings in `.env.local` |
| `npm run test:db` | Applies all migrations to in-memory Postgres (PGlite) and checks RLS, tenant isolation and pipeline triggers. No Docker needed. |

## Email queue worker

Stage moves queue emails in `messages` (interview invite and offer at once, rejection after 48 hours). Due emails are sent straight after the move. Delayed ones, and ones held back by quiet hours (8am–9pm in the candidate's time zone) or a failed attempt, are sent by `GET /api/cron/messages`. Call it every 5 minutes with `Authorization: Bearer $CRON_SECRET`:

- **Vercel:** add `{"crons":[{"path":"/api/cron/messages","schedule":"*/5 * * * *"},{"path":"/api/cron/retention","schedule":"0 19 * * *"}]}` to `vercel.json` and set `CRON_SECRET`. Vercel sends the header itself.
- **Anywhere else:** any scheduler, e.g. `curl -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron/messages`.
- **Locally:** run that curl against `http://localhost:3000` when you want delayed emails to go out.

### Deployment (Vercel + Supabase)

- Production: https://mycareer-one.vercel.app (Vercel project `mycareer`, region `sin1`). Pushing to `main` deploys automatically.
- Environment variables are set in Vercel (Production) from `.env.local`; `NEXT_PUBLIC_SITE_URL` is the production URL.
- Vercel Hobby runs crons once a day, so `vercel.json` schedules the retention job daily and the message worker daily as a fallback. The 5-minute message schedule runs in Supabase (`pg_cron` job `mycareer-messages` calling the endpoint via `pg_net`, with `CRON_SECRET` in Supabase Vault as `mycareer_cron_secret`). If you rotate `CRON_SECRET`, update it in Vercel **and** with `select vault.update_secret(...)`.
- Supabase Auth → URL Configuration must list the production URL (Site URL and `https://mycareer-one.vercel.app/**` redirect).

### Retention worker

`GET /api/cron/retention` (same secret, once a day; `0 19 * * *` UTC is 3am in Malaysia) deletes candidates whose last role closed more than the organisation's retention period ago (default 12 months). A role counts as closed when the job is closed or archived, or once its closing date passes. Candidates with an application to a job that is still open are kept. Each deletion removes the candidate's rows by cascade and their resume files, and is audited as `candidate.retention_delete`. HR can see who is due in Settings → Privacy and on each profile.

## Layout

```
src/app/[lang]/careers/[org]     public careers site in English (/careers/…, rewritten to /en/…) and
                                 Bahasa Melayu (/ms/careers/…); text in src/lib/i18n/careers.ts
src/app/app/(workspace)          HR app (requires membership)
src/app/app/onboarding           create organisation → caller becomes Org Admin
src/app/login, src/app/auth      sign-in / sign-up / email confirmation
src/lib/supabase                 server (user, RLS), public (anon, cacheable), admin (service role)
src/proxy.ts                     session refresh + optimistic /app guard
supabase/migrations              schema, RLS, triggers, seed per organisation
supabase/tests                   schema test (PGlite)
```

## Security notes

- Authorisation lives in Postgres RLS; the proxy is only an optimistic redirect.
- Anonymous users can read only public columns of organisations and published jobs.
- Applications are written by the server (service role) after validation, consent and upload checks — anon has no insert rights. `public.submit_application` does all the inserts in one transaction and is executable by `service_role` only.
- Resume type is checked from the file's bytes (`%PDF-` / Word ZIP), not its name or browser MIME type. New files are `scan_status = 'pending'`; **no malware scanner is wired up yet**. Until one is, HR can open pending files (with a warning on the profile); files marked `infected` are refused. Resumes are served from the storage domain via 60-second signed URLs, never from the app's origin.
- `audit_log` is append-only. The only exceptions are cascades: deleting an organisation removes its log, and deleting a user clears `actor_id`.
- Public forms are rate-limited in Postgres (`hit_rate_limit`, works across serverless instances): applications 10/hour per network and 5/day per email; data requests 10/hour per network plus 3/day per email. Keys are HMAC hashes, never raw IPs or emails, and old windows are cleared daily. Both forms also have a honeypot field.
- The seeded privacy notice is marked DRAFT and needs legal review before real candidates apply.
- Data requests (AP-05): candidates confirm by email before HR sees a request; the public form gives the same reply whether or not an address is on file and allows 3 requests per address per day. Exports leave out internal HR notes and rejection reasons, and **whether those must be disclosed is a question for legal review**. Erasure deletes the candidate's rows by cascade and their resume files, and keeps only the request record.
- Applicant portal: candidates have no account. A sign-in link (30 min, single use, button press so mail scanners cannot use it) becomes an HttpOnly session cookie; only SHA-256 hashes of tokens are stored, in server-only tables. The portal shows candidate-facing stage names and emails actually sent, never notes, reasons or who moved them; a rejection appears only once its email has gone out (or after 48h).
- Resume keyword scanning: resume text (PDF via PDF.js, text only, first 30 pages; DOCX via mammoth after a zip-bomb check on the declared unpacked size; 20 s limit; 100k characters) is stored in `resume_texts` with the same RLS as the file, server-written only, and deleted with the file or candidate. `jobs.keywords` is not granted to visitors. Showing highlighted resume text is audited (`resume.text_view`). Scores are request-time, explainable keyword matches and never move or reject anyone. Tests: `npm run test:keywords`.
- PWA: the service worker never caches pages or API data, so no candidate data is stored on a device; push texts never include candidate names (lock screens). VAPID keys: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Security headers (nosniff, frame DENY, referrer policy) on all routes.
- Resumes live in a private bucket with no client policies; access goes through the server, which writes `audit_log` and returns a short-lived signed URL.
- Supabase grants new tables to `anon` by default: every new migration must enable RLS and revoke/grant explicitly.

## MVP progress

- [x] Schema, RLS, triggers, org bootstrap
- [x] Auth, onboarding, HR shell, dashboard (HR-01)
- [x] Careers list + job detail with Google Jobs markup (AP-01, AP-02)
- [x] Job create/edit/publish/close/archive with screening questions (HR-02, HR-03)
- [x] Application form: resume upload, screening answers, PDPA consent, confirmation email (AP-03, AP-04)
- [ ] Malware scanning and DOCX→PDF preview for uploaded resumes
- [x] Candidate list + profile + audited resume access (HR-04, HR-05)
- [x] Pipeline board with realtime, rejection reason and undo (HR-06)
- [x] Notes with @mentions and in-app notifications; editable EN/MS email templates and stage-email settings (HR-07, HR-08)
- [x] Team invites (7-day, email-bound links), roles, last-admin guard, hiring-manager assignment to jobs
- [x] Message sender worker (quiet hours, retries); needs a scheduler in production
- [x] Recover messages stuck in `sending` (after 10 minutes) if a send crashes mid-way
- [x] Rate limits on the public application and data-request forms
- [x] Data access/correction/deletion requests with email verification, 21-day queue, export link and erasure (AP-05)
- [x] Automatic deletion after the retention period (default 12 months, set in Settings → Privacy) and versioned privacy notice editor
- [x] Talent-pool opt-in: optional separate consent (apply form, or join/leave in My applications); members kept `talent_pool_months` (default 24) after the later of last role closing and joining; HR filter, badge and profile status; EN/MS talent-pool notice in Settings → Privacy
- [x] Careers site, application form, "Your data" pages and candidate emails in English and Bahasa Melayu (HR app stays English)
- [x] Applicant portal (My applications): passwordless one-time email link, 7-day session cookie per organisation; status, emails, withdraw, replace resume; rejections hidden during HR's undo window
- [x] Installable HR app (PWA): manifest + generated icons on HR pages only, service worker (offline page, push, never caches pages), web push for mentions / assignments / withdrawals / data requests, per-device opt-in on Notifications
- [x] Candidate-side interface: own header and navigation (Jobs · My applications · Your data · language), teal brand accent, careers home with job cards, job page with summary panel
- [x] Job descriptions: recruiter template, formatting toolbar (## headings, - bullets, 1. numbers, **bold**) with preview; old plain text structured automatically; formatted HTML for Google Jobs
- [x] Forgot password for HR: reset link via our email provider (admin-generated recovery token), scanner-safe button, same reply for unknown emails, rate-limited
- [x] Main address opens the careers site of `DEFAULT_CAREERS_ORG` (`/` English, `/ms` Malay); HR's product page is `/for-employers`, sign-in stays at `/login`
- [x] WCAG 2.2 AA pass (automated): axe-core on 26 candidate and HR pages in light, dark and phone views — 0 violations; dark-mode text contrast fixed throughout; "Skip to content" link (EN/MS) on the careers site and HR app; no sideways scrolling at 390px; keyboard alternative to drag-and-drop on the pipeline board. A screen-reader walk-through (NVDA / VoiceOver) by a person is still recommended before launch.
- [x] Resume keyword scanning: per-job keywords (alternatives with `|`, weight, must-have; suggestions from the description), resume text read automatically on apply / replace (older resumes on demand), score badges on the pipeline, highlighted resume and found/missing keywords on the candidate profile, and a Resume insights page per job (score distribution, average/median, keyword coverage, must-have pass rate, average by stage, ranking)
- [x] Candidate scorecard: per-job requirements (minimum years of experience, minimum education SPM→PhD, languages; each can be a must-have) read from the CV (work-history date ranges incl. Malay months and "Present"/"Sekarang", stated years as fallback; highest qualification incl. Sarjana Muda/Sarjana; language names in English and Malay). Overall match = skills 40 / experience 25 / education 20 / languages 15, rescaled to what is set. Profile shows met / partly / not met / not found per requirement; the CV lines behind each result appear only in the audited CV view. Insights adds requirement pass rates, experience and education spread, and ranking by overall match. Tests: `npm run test:requirements`
- [x] Dashboard match overview: across all open jobs, CVs scored, average/median match and how many meet every must-have; a per-job table (applicants, scored, unread, average, median, must-haves, high/mid/low spread) linking to each job's insights; top matches still at New/Under review; and a "needs attention" list (CVs not read yet, CVs with no readable text, jobs with no requirements). Scored at request time from stored CV text, RLS-scoped (hiring managers see only their jobs), no CV text on the page (`npm run test:overview`)
