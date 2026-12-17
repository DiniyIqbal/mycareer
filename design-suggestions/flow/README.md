# MyCareer flow board

`index.html` / `mycareer-flow.png` show the 12 screens in the order people use them,
captured from the running app with mock data. **All 12 are already built**; this
board is a record of the current UI, not a spec still to be implemented.

| # | Screen | Route | Main file(s) |
|---|---|---|---|
| 01 | Careers landing | `/[lang]/careers/[org]` | `src/app/[lang]/careers/[org]/page.tsx` |
| 02 | Job detail | `/[lang]/careers/[org]/jobs/[jobId]` | `src/app/[lang]/careers/[org]/jobs/[jobId]/page.tsx` |
| 03–05 | Apply, steps 1–3 | `…/jobs/[jobId]/apply` | `…/apply/page.tsx`, `…/apply/apply-form.tsx` |
| 06 | Application sent | same route, after submit | `ApplySent` in `…/apply/apply-form.tsx` |
| 07 | My applications | `/[lang]/careers/[org]/my` | `…/my/page.tsx`, `…/my/portal-forms.tsx` |
| 08 | HR login | `/login` | `src/app/login/page.tsx`, `login-form.tsx` |
| 09 | Dashboard | `/app` | `src/app/app/(workspace)/page.tsx` |
| 10 | Candidates | `/app/candidates` | `src/app/app/(workspace)/candidates/page.tsx` |
| 11 | Pipeline | `/app/jobs/[jobId]/pipeline` | `…/jobs/[jobId]/pipeline/page.tsx`, `board.tsx` |
| 12 | Candidate profile | `/app/candidates/[candidateId]` | `…/candidates/[candidateId]/page.tsx`, `resume-match.tsx`, `stage-select.tsx`, `notes.tsx` |

Shared: workspace header and nav (`(workspace)/layout.tsx`, `nav-links.tsx`, `account-menu.tsx`),
careers header (`careers-header.tsx`), wording in `src/lib/i18n/careers.ts` (EN and MS),
24-hour dates in `src/lib/dates.ts`.
