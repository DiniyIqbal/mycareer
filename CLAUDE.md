@AGENTS.md

# MyCareer — project guide for Claude

## Summary
Applicant tracking system for Malaysian small and mid-size companies.
- HR side: `/app/*`, for admins, recruiters and hiring managers.
- Applicant side: careers site at `/[lang]/careers/[org]`, in English and Malay.
- Multi-tenant (each company is one org), PDPA-compliant: consent notices, data requests, retention, audit log.

## Stack
- Next.js 16 App Router (read node_modules/next/dist/docs before writing code), React 19, TypeScript.
- Tailwind CSS v4: tokens live in `src/app/globals.css` under `@theme`.
- Supabase (Postgres + RLS, Auth, Storage).
- Vercel. Email goes through Gmail (later Resend).
- Do not add another framework or UI kit.

## Folder conventions
- `src/app/app/(workspace)/…`: HR pages. Server components load data; client components live in the same folder (`board.tsx`, `*-editor.tsx`); server actions are in `actions.ts`.
- `src/components/ui/`: shared presentational components (Button, Card, Badge, Stat, Table, EmptyState, Skeleton, ErrorState). No data fetching.
- `src/lib/`: domain logic. Pure modules get unit tests in `scripts/test-*.mjs`; server-only modules import "server-only".
- `supabase/migrations/`: one new file per schema change (never edit an applied one), with checks in `supabase/tests/schema.test.mjs`.
- Do not change the schema, RLS, auth or data logic without asking.

## Design tokens (HR app and careers site) — use these, never raw hex or palette colours
Defined in `globals.css` (CSS variables mapped in `@theme inline`), each with a light value and a dark value. Use them as Tailwind classes, e.g. `bg-canvas`, `bg-surface`, `text-ink-muted`, `border-line`, `bg-accent-soft text-accent-ink`, `bg-band text-band-ink`, `shadow-card`.

**Light only.** The site does not follow the device's dark mode: `color-scheme: light` on `html`, and `dark:` classes apply only under a `.dark` class that nothing sets (`@custom-variant dark` in `globals.css`). The Dark column below is kept for a possible opt-in toggle later; do not switch it back to `prefers-color-scheme`.

**Brand: Al-Farhain Medical Centre, about 70% white and 30% teal blue / turquoise.**
- Pages, cards and content stay white. Teal fills the large areas: the `band` (HR header and nav; careers header, landing hero, job title area and footer).
- Teal blue `#0a7c8a` carries white text (4.9:1). Turquoise `#2ec4c6` (`accent-bright` / `brand-bright`) is a highlight only: behind dark `ink` text or decorative, never with white text (2.1:1).
- On a `band`, text is `band-ink`, borders are `band-line`, hover is `band-strong`, the focus outline is `outline-band-ink` (white), and a main button turns white with `brand-ink` text so it doesn't vanish into the teal.
- `accent-*` (light and dark) is used across both sides. `brand-*` holds the same light values as static colours and is used on the careers site with `dark:` overrides.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | #ffffff | #071214 | page background |
| `surface` | #ffffff | #0f1e21 | cards, panels |
| `surface-muted` | #f1f8f9 | #16292d | table headers, inputs, chips |
| `line` | #d3e7e9 | #22393d | borders, dividers |
| `ink` | #0f0f0f | #eef7f8 | primary text |
| `ink-muted` | #45585b | #9fb7ba | secondary text (≥4.5:1 on canvas, surface and surface-muted) |
| `ink-inverse` | #ffffff | #071214 | text on `ink` |
| `accent` | #0a7c8a | #2ec4c6 | links, primary actions, focus ring |
| `accent-strong` | #086470 | #5ad6d8 | hover/pressed |
| `accent-bright` | #2ec4c6 | #2ec4c6 | turquoise highlight (dark text or decoration only) |
| `accent-soft` | #e3f6f7 | #0d3a40 | accent fills, selected states |
| `accent-ink` | #07505a | #c9f3f4 | text on `accent-soft` |
| `band` | #0a7c8a | #0b4a52 | the large teal areas (header, nav, hero, footer) |
| `band-strong` | #086470 | #083a41 | nav strip and hover on a `band` |
| `band-ink` | #ffffff | #eef7f8 | text, icons and focus outline on a `band` |
| `band-line` | white / 40% | white / 25% | borders of controls on a `band` |

Careers-site `brand-*` (static, light values): `brand` #0a7c8a, `brand-strong` #086470, `brand-bright` #2ec4c6, `brand-soft` #e3f6f7, `brand-ink` #07505a.

The browser/PWA theme colour is #0a7c8a (HR layout, login page, `pwa/manifest.webmanifest`).

Status colours (badge background / text):
- success: emerald-100 / emerald-900
- warning: amber-100 / amber-900
- danger: red-100 / red-800
- info: sky-100 / sky-900

Other tokens:
- **Font:** Geist Sans for all UI; Geist Mono for CV text and code only. Remove the Arial override on `body`.
- **Type scale:**
  - 12 meta
  - 14 body/table
  - 16 lead
  - 20 card title
  - 28 page title (font-medium)
  - 40–56 KPI numbers (font-light, tabular-nums)
- **Spacing:** Tailwind's 4 px scale. Card padding 20–24 (p-5/p-6), grid gaps 16–24, sections 32–40 apart.
- **Radius:**
  - `rounded-full` for pills, buttons, nav items, badges
  - `rounded-xl` (12) for inputs and small tiles
  - `rounded-3xl` (24) for cards
- **Shadows:**
  - `shadow-card`: 0 1px 2px rgb(10 124 138/.05), 0 10px 26px -14px rgb(10 124 138/.14) (teal-tinted)
  - `shadow-pop`: menus and dialogs
  - No shadows in dark mode (use `line` borders).

## Component rules
- **Buttons:** pill shaped, at least 40 px tall (44 px for touch targets on mobile).
  - Primary is `ink` fill with `ink-inverse` text; accent fill is for a page's single main call to action.
  - Secondary is `surface` with a `line` border; ghost is for toolbars; destructive is red-700 fill.
  - Disabled buttons use opacity-50 and `aria-disabled`.
  - A button that triggers an action uses a verb ("Move to Interview"), never "Click here".
- **Cards:** `surface`, `rounded-3xl`, `shadow-card`, title at 20 px plus an optional muted hint, and an optional top-right ↗ link to the full page.
- **Tables:**
  - Built with `<table>`, `<caption>` (sr-only if needed), `th scope`, and right-aligned numbers with tabular-nums.
  - Header row in `surface-muted`.
  - Rows are 48 px tall at minimum, with no zebra striping.
  - Scroll horizontally inside the card on small screens.
- **Badges:** pill, 12 px semibold, status colour plus a text label (never colour alone). Match score uses the high/mid/low bands: ≥70 / 40–69 / <40.
- **Forms:**
  - Visible `<label>` for every field.
  - Hint text sits under the field.
  - Errors are linked with `aria-describedby` and `role="alert"` for the summary.
  - Inputs are `rounded-xl` with a `line` border, `surface` background and an `accent` focus ring.
- **States:** every data block has all four.
  - Loading: a skeleton with the same shape, `animate-pulse`, `aria-busy`, plus an sr-only "Loading…".
  - Empty: an icon, one sentence and one action.
  - Error: what failed plus "Try again", and nothing technical.
  - No results: says the filter matched nothing and offers "Clear filters".
- **Icons:** inline SVG, `aria-hidden`, 20 px. Icon-only buttons have an `aria-label`.

## Accessibility (WCAG 2.2 AA)
- Text contrast is ≥4.5:1 (≥3:1 for large text and UI parts). Never `zinc-400`/`zinc-500` text on light backgrounds.
- Everything works by keyboard in a logical order:
  - Visible focus ring: `outline-2 outline-offset-2 outline-accent`.
  - The skip link stays.
  - Drag and drop always has a keyboard/select alternative.
- Meaning is never carried by colour alone; charts write their numbers out; decorative bars are `aria-hidden`.
- One `h1` per page and headings in order. Landmarks: `header`, `nav`, `main`, and sections with `aria-labelledby`.
- Touch targets are ≥44×44 px at 375 px wide. Respect `prefers-reduced-motion`.

## Wording (English)
- Plain, short, sentence case ("Upcoming interviews", not "UPCOMING INTERVIEWS"). Name things the way HR does: candidate, job, stage, interview, applied.
- Dates use the org's time zone in the form "7 Dec 2026, 10:30". Numbers use en-MY formatting.
- Scores are always framed as an aid ("help you sort — not a decision"). Never show age, race, religion, gender or marital status.
- Error messages say what happened and what to do next. No blame, no codes.

## Data and privacy
- Never put secrets, keys or real applicant data in code, tests, screenshots or commits; use mock data. `.env.local` stays gitignored.
- The service-role key is server-only.
- Pages only show what RLS allows; CV text appears only in the audited evidence view.

## In scope now (UI/UX polish)
1. Recruiter home dashboard: `/app`, `src/app/app/(workspace)/page.tsx`.
2. Kanban pipeline: `/app/jobs/[jobId]/pipeline`.
3. The shared workspace header/nav and `src/components/ui/*` that these two pages need.
4. New: an interviews table (migration + RLS + tests) to power "Upcoming interviews".

Other pages are out of scope until approved.

## Workflow
- Small, reviewable changes.
- Before showing work, run: `npm run typecheck`, `npm run lint`, `npm run build` and the relevant `npm run test:*`.
- Deploy a Vercel preview and share the link.
- Never commit or push: the user commits to GitHub manually.
- Ask before installing packages, deleting files or running destructive commands.

## Definition of done (every screen)
- Responsive and usable at 375, 768 and 1440 px.
- WCAG AA contrast, full keyboard navigation, correct labels and aria attributes.
- Empty, loading, error and no-results states present.
- Lighthouse 90+ for performance and accessibility.
- No console errors; TypeScript and ESLint pass; `next build` succeeds.

## Polish workflow
Project-level skills live in `.claude/skills` (pinned in `skills-lock.json`).
- Work in small passes, one page at a time, and show the changes before moving on.
- Do not change layout, features, routes or database logic unless asked.
- Pass order for each page:
  1. `impeccable` critique.
  2. Fix the top issues with `impeccable` polish.
  3. `web-design-guidelines` review for accessibility and responsiveness.
  4. `anti-ui-slop` as the final check.
- Page order:
  1. Public landing, job list, job detail, application form, success page.
  2. HR login, dashboard, applicant pipeline, applicant detail.
- Check mobile first on the public pages. Check empty, loading and error states on every page.
- Keep the Al-Farhain teal palette above (about 70% white, 30% teal) and the logo; do not replace them with new ones.
