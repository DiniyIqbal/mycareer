import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { buildOverview, type Bands, type OverviewApp } from "@/lib/resume/overview";
import { hasCriteria, readCriteria, scoreAcrossJobs, type JobCriteria } from "@/lib/resume/scores";
import { zonedTimeToIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { Badge, ScoreBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { DashboardSkeleton, EmptyState } from "@/components/ui/states";

// Most recent applications to open jobs that are scored for the overview.
const APP_LIMIT = 1500;

// HR-01: totals come straight from the database on every request, scoped by
// RLS (hiring managers only see their assigned jobs and candidates). Resume
// match scores are worked out at request time from the stored CV text.
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const m = await requireMembership();
  await connection(); // "now" (for "Present" in CVs) is request time
  const supabase = await createClient();
  const hr = isHr(m);

  // New applications: since midnight today, and over the last 7 calendar days (today and the
  // 6 before it), both in the organisation's time zone. RLS limits hiring managers to their jobs.
  const todayYmd = new Intl.DateTimeFormat("en-CA", { timeZone: m.orgTimezone }).format(new Date());
  const [ty, tm, td] = todayYmd.split("-").map(Number);
  const weekStartYmd = new Date(Date.UTC(ty, tm - 1, td - 6)).toISOString().slice(0, 10);
  const newSince = (ymd: string) =>
    supabase.from("applications").select("id", { count: "exact", head: true })
      .eq("org_id", m.orgId).gte("submitted_at", zonedTimeToIso(ymd, 0, 0, 0, m.orgTimezone));

  const [candidates, jobsRes, stagesRes, newWeek, newToday] = await Promise.all([
    supabase.from("candidates").select("id", { count: "exact", head: true }).eq("org_id", m.orgId),
    supabase
      .from("jobs")
      .select("id, title, location, keywords, requirements, applications(count)")
      .eq("org_id", m.orgId)
      .eq("status", "published")
      .order("published_at", { ascending: false }),
    supabase.from("pipeline_stages").select("id, name, kind").eq("org_id", m.orgId),
    newSince(weekStartYmd),
    newSince(todayYmd),
  ]);
  if (candidates.error) throw candidates.error;
  if (newWeek.error) throw newWeek.error;
  if (newToday.error) throw newToday.error;
  const newWeekCount = newWeek.count ?? 0;
  const newTodayCount = newToday.count ?? 0;
  if (jobsRes.error) throw jobsRes.error;
  if (stagesRes.error) throw stagesRes.error;

  // Upcoming interviews: RLS limits hiring managers to their assigned jobs.
  const interviewsRes = await supabase
    .from("interviews")
    .select("id, application_id, scheduled_at, mode, location, applications(candidate_id, candidates(full_name), jobs(title))")
    .eq("org_id", m.orgId)
    .eq("status", "scheduled")
    .gte("ends_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(6);
  if (interviewsRes.error) throw interviewsRes.error;
  const upcoming = interviewsRes.data;

  const jobs = jobsRes.data.map((j) => {
    const criteria = readCriteria(j);
    return {
      id: j.id, title: j.title, location: j.location as string | null,
      criteria: hasCriteria(criteria) ? criteria : undefined,
      applicants: (j.applications as unknown as { count: number }[])[0]?.count ?? 0,
    };
  });
  const criteriaOf = new Map<string, JobCriteria | undefined>(jobs.map((j) => [j.id, j.criteria]));

  let rows: { id: string; job_id: string; candidate_id: string; stage_id: string; resume_file_id: string | null; candidates: unknown }[] = [];
  if (jobs.length) {
    const appsRes = await supabase
      .from("applications")
      .select("id, job_id, candidate_id, stage_id, resume_file_id, candidates(full_name)")
      .eq("org_id", m.orgId)
      .in("job_id", jobs.map((j) => j.id))
      .order("submitted_at", { ascending: false })
      .limit(APP_LIMIT);
    if (appsRes.error) throw appsRes.error;
    rows = appsRes.data;
  }
  const truncated = rows.length >= APP_LIMIT;

  const scores = await scoreAcrossJobs(supabase, rows, (a) => criteriaOf.get(a.job_id), new Date());
  const stages = new Map((stagesRes.data ?? []).map((s) => [s.id, s]));
  const apps: OverviewApp[] = rows.map((a) => {
    const s = scores.get(a.id)!;
    const stage = stages.get(a.stage_id);
    return {
      id: a.id, jobId: a.job_id, candidateId: a.candidate_id,
      name: (a.candidates as { full_name: string } | null)?.full_name ?? "Unknown",
      stageKind: stage?.kind ?? "", stageName: stage?.name ?? "",
      state: s.state, card: s.card,
    };
  });
  const o = buildOverview(jobs.map((j) => ({ id: j.id, title: j.title, location: j.location, hasCriteria: !!j.criteria })), apps);
  const applicantsOf = new Map(jobs.map((j) => [j.id, j.applicants]));
  const jobTitleOf = new Map(jobs.map((j) => [j.id, j.title]));
  const scheduledAppIds = new Set(upcoming.map((i) => i.application_id));
  const unscheduledInterviews = apps
    .filter((a) => a.stageKind === "interview" && !scheduledAppIds.has(a.id))
    .slice(0, 6);
  // The interviews card opens Candidates filtered to the Interview stage. The filter takes one
  // stage, so with zero or several interview-kind stages it opens the unfiltered list instead.
  const interviewStages = (stagesRes.data ?? []).filter((s) => s.kind === "interview");
  const interviewsHref = interviewStages.length === 1 ? `/app/candidates?stage=${interviewStages[0].id}` : "/app/candidates";
  // Today in the organisation's time zone, e.g. "Wednesday, 16 Dec 2026".
  const now = new Date();
  const today = {
    label: new Intl.DateTimeFormat("en-MY", { timeZone: m.orgTimezone, weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(now),
    iso: todayYmd, // YYYY-MM-DD
  };
  const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "–");

  const scoredTotal = o.bands.high + o.bands.mid + o.bands.low;
  const attention = o.unread > 0 || o.unreadable > 0 || o.jobsWithoutCriteria.length > 0;

  return (
    <main>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {/* What this page is (today's overview), not a greeting to the company. */}
          <h1 className="text-[28px] font-medium leading-tight tracking-tight text-balance sm:text-4xl">Today at {m.orgName}</h1>
          <p className="mt-1.5 text-sm font-medium text-ink">
            <time dateTime={today.iso}>{today.label}</time>
          </p>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Match scores compare each CV with the job&apos;s requirements and keywords. They help you sort and compare — they are not a decision.
            {truncated && ` Based on the latest ${APP_LIMIT.toLocaleString("en-MY")} applications.`}
          </p>
        </div>
        {/* Candidates is already in the main nav and the first figure below. */}
        {hr && (
          <Link
            href="/app/jobs/new"
            className="inline-flex min-h-11 shrink-0 items-center self-start rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong sm:self-auto"
          >
            New job
          </Link>
        )}
      </div>

      {/* Row 2: what to do today first: upcoming interviews (7 cols) beside the teal
          Needs attention panel (5 cols), stretched to equal height. On a phone, interviews come first. */}
      <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <Card id="interviews" title="Upcoming interviews" hint="Scheduled interviews and candidates in the Interview stage awaiting a time." href={interviewsHref} hrefLabel={interviewStages.length === 1 ? `Open candidates in the ${interviewStages[0].name} stage` : "Open candidates to schedule more"} className="h-full lg:col-span-7">
          {upcoming.length === 0 && unscheduledInterviews.length === 0 ? (
            <EmptyState
              title="No interviews scheduled"
              description="Move a candidate to the Interview stage or open a candidate profile to schedule one."
              actionHref="/app/candidates"
              actionLabel="Browse candidates"
            />
          ) : (
            <ol className="divide-y divide-line">
              {upcoming.map((i) => {
                const start = new Date(i.scheduled_at);
                const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-MY", { timeZone: m.orgTimezone, ...o }).format(start);
                const app = i.applications as unknown as { candidate_id: string; candidates: { full_name: string } | null; jobs: { title: string } | null } | null;
                return (
                  <li key={i.id} className="flex min-h-14 items-center gap-3 py-3.5 sm:gap-4">
                    <div aria-hidden className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
                      <span className="text-xl font-light leading-none tabular-nums">{part({ day: "numeric" })}</span>
                      <span className="mt-0.5 text-xs font-medium">{part({ month: "short" })}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link href={`/app/candidates/${app?.candidate_id}#application-${i.application_id}`} className="font-medium hover:underline">{app?.candidates?.full_name ?? "Candidate"}</Link>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">{app?.jobs?.title}{i.location ? ` · ${i.location}` : ""}</p>
                    </div>
                    <div className="shrink-0 space-y-1 text-right">
                      <p className="text-sm tabular-nums"><span className="sr-only">{part({ day: "numeric", month: "short", year: "numeric" })}, </span>{part({ hour: "numeric", minute: "2-digit" })}</p>
                      <Badge tone="info">{{ in_person: "In person", video: "Video", phone: "Phone" }[i.mode as string] ?? "Interview"}</Badge>
                    </div>
                  </li>
                );
              })}
              {unscheduledInterviews.map((a) => (
                <li key={`pending-${a.id}`} className="flex min-h-14 items-center gap-3 py-3.5 sm:gap-4">
                  <div aria-hidden className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface-muted/60 text-ink-muted">
                    {/* No date yet: an empty clock, where scheduled rows show the date. The
                        "Needs scheduling" badge carries the meaning in words. */}
                    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="8.5" />
                      <path d="M12 7.5V12l3 2" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/candidates/${a.candidateId}#application-${a.id}`} className="font-medium hover:underline">{a.name}</Link>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">{jobTitleOf.get(a.jobId) ?? "Open role"} · {a.stageName}</p>
                  </div>
                  {/* One control that names the action (and so the state): no separate
                      "Needs scheduling" badge saying the same thing. */}
                  <Link href={`/app/candidates/${a.candidateId}#application-${a.id}`}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-accent-ink transition-colors hover:bg-accent-soft">
                    <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="14" height="13" rx="2" />
                      <path d="M3 8h14M7 2.5v3M13 2.5v3M10 10.5v4M8 12.5h4" />
                    </svg>
                    Schedule<span className="sr-only"> an interview with {a.name}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {/* The brand teal marks the one panel to act on. Each item leads with its own
            count (CVs and jobs are not added together). */}
        <section aria-labelledby="attention" className="flex h-full flex-col justify-between rounded-3xl bg-band p-5 text-band-ink shadow-card sm:p-6 lg:col-span-5">
          <div>
            <h2 id="attention" className="text-xl font-medium leading-snug tracking-tight">Needs attention</h2>
            {!attention ? (
              <p className="mt-5 text-sm leading-relaxed">Nothing right now. Every CV for an open job has been read and scored.</p>
            ) : (
              <ul className="mt-5 space-y-3 text-sm leading-relaxed [&_a]:rounded [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-2 [&_a]:hover:decoration-2 [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-offset-2 [&_a]:focus-visible:outline-band-ink">
                {o.unread > 0 && (
                  <li className="rounded-2xl bg-band-strong p-3.5">
                    <span className="font-medium">{o.unread} {o.unread === 1 ? "CV hasn't" : "CVs haven't"} been read yet.</span>{" "}
                    Open the job&apos;s insights and choose Read CVs:{" "}
                    {o.jobs.filter((j) => j.unread).map((j, i) => (
                      <span key={j.id}>{i > 0 && ", "}<Link href={`/app/jobs/${j.id}/insights`}>{j.title}</Link> ({j.unread})</span>
                    ))}
                  </li>
                )}
                {o.unreadable > 0 && (
                  <li className="rounded-2xl bg-band-strong p-3.5">
                    <span className="font-medium">{o.unreadable} {o.unreadable === 1 ? "CV has" : "CVs have"} no readable text</span>{" "}
                    (often a scanned image), so {o.unreadable === 1 ? "it isn't" : "they aren't"} scored. Open the file to read {o.unreadable === 1 ? "it" : "them"}:{" "}
                    {o.jobs.filter((j) => j.unreadable).map((j, i) => (
                      <span key={j.id}>{i > 0 && ", "}<Link href={`/app/candidates?job=${j.id}`}>{j.title}</Link> ({j.unreadable})</span>
                    ))}
                  </li>
                )}
                {o.jobsWithoutCriteria.length > 0 && (
                  <li className="rounded-2xl bg-band-strong p-3.5">
                    <span className="font-medium">{o.jobsWithoutCriteria.length} open {o.jobsWithoutCriteria.length === 1 ? "job has" : "jobs have"} no requirements</span>, so {o.jobsWithoutCriteria.length === 1 ? "its" : "their"} CVs aren&apos;t scored:{" "}
                    {o.jobsWithoutCriteria.map((j, i) => (
                      <span key={j.id}>{i > 0 && ", "}{hr ? <Link href={`/app/jobs/${j.id}/insights`}>{j.title}</Link> : j.title}</span>
                    ))}
                  </li>
                )}
              </ul>
            )}
          </div>
          <p className="mt-5 border-t border-band-line pt-3 text-xs">
            {attention ? "Resolve items above so every candidate gets a complete match score." : "All published jobs and readable CVs are up to date."}
          </p>
        </section>
      </div>

      {/* Row 3: one panel of key figures split by hairlines (a 1px gap over the line colour), not five
          separate cards. New applications leads ("who applied since I last looked?");
          it spans both columns on a phone so the other four pair up evenly. */}
      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line shadow-card lg:grid-cols-5">
        <div className="col-span-2 bg-surface p-5 sm:p-6 lg:col-span-1">
          <Stat
            label="New applications, last 7 days"
            value={<Link href="/app/candidates" className="rounded underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{newWeekCount}<span className="sr-only"> new {newWeekCount === 1 ? "application" : "applications"} in the last 7 days, open the candidate list</span></Link>}
            note={newTodayCount ? `${newTodayCount} today` : "None today"}
          />
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <Stat
            label="Candidates"
            value={<Link href="/app/candidates" className="rounded underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{candidates.count ?? 0}<span className="sr-only"> {candidates.count === 1 ? "candidate" : "candidates"}, open the candidate list</span></Link>}
          />
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <Stat
            label="Active jobs"
            value={<Link href="/app/jobs" className="rounded underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{jobs.length}<span className="sr-only"> active {jobs.length === 1 ? "job" : "jobs"}, open the job list</span></Link>}
          />
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <Stat
            label="Average match"
            value={o.average === null ? "–" : `${o.average}%`}
            note={o.median === null ? undefined : `Median ${o.median}%`}
          />
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <Stat
            label="Meet all must-haves"
            value={o.mustHave.scored ? `${o.mustHave.met}/${o.mustHave.scored}` : "–"}
            note={o.mustHave.scored ? pct(o.mustHave.met, o.mustHave.scored) : "No must-haves set"}
          />
        </div>
      </dl>

      {/* Row 4: how candidates score: Match spread beside Top matches, equal height */}
      <div className="mt-6 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <Card
          id="spread"
          title="Match spread"
          hint={`${scoredTotal} ${scoredTotal === 1 ? "CV" : "CVs"} scored across open jobs.`}
          href="/app/jobs"
          hrefLabel="Open jobs to adjust requirements"
          className="h-full"
        >
          {scoredTotal === 0 ? (
            <EmptyState
              title="No CVs scored yet"
              description="Publish a job with requirements or keywords to see how candidate scores distribute."
              actionHref={hr ? "/app/jobs" : undefined}
              actionLabel={hr ? "Review jobs" : undefined}
            />
          ) : (
            <div className="flex flex-1 flex-col justify-between gap-5">
              {/* Proportions only: the counts and percentages are written out once, in the tiles below.
                  Widths are the true shares; min-w-2 keeps a band with a single CV visible. */}
              <div aria-hidden className="flex h-3 gap-1">
                {o.bands.high > 0 && <div className={`min-w-2 basis-0 rounded-full ${BAND.high.fill}`} style={{ flexGrow: o.bands.high }} />}
                {o.bands.mid > 0 && <div className={`min-w-2 basis-0 rounded-full ${BAND.mid.fill}`} style={{ flexGrow: o.bands.mid }} />}
                {o.bands.low > 0 && <div className={`min-w-2 basis-0 rounded-full ${BAND.low.fill}`} style={{ flexGrow: o.bands.low }} />}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-line bg-surface-muted/50 p-3">
                  <p className="text-xs text-ink-muted"><Swatch c={BAND.high.fill} />High (70%+)</p>
                  <p className="mt-1 text-lg font-medium tabular-nums text-ink">{o.bands.high}</p>
                  <p className="text-xs tabular-nums text-ink-muted">{pct(o.bands.high, scoredTotal)}</p>
                </div>
                <div className="rounded-2xl border border-line bg-surface-muted/50 p-3">
                  <p className="text-xs text-ink-muted"><Swatch c={BAND.mid.fill} />Mid (40–69%)</p>
                  <p className="mt-1 text-lg font-medium tabular-nums text-ink">{o.bands.mid}</p>
                  <p className="text-xs tabular-nums text-ink-muted">{pct(o.bands.mid, scoredTotal)}</p>
                </div>
                <div className="rounded-2xl border border-line bg-surface-muted/50 p-3">
                  <p className="text-xs text-ink-muted"><Swatch c={BAND.low.fill} />Low (&lt;40%)</p>
                  <p className="mt-1 text-lg font-medium tabular-nums text-ink">{o.bands.low}</p>
                  <p className="text-xs tabular-nums text-ink-muted">{pct(o.bands.low, scoredTotal)}</p>
                </div>
              </div>
            </div>
          )}
        </Card>

        <Card id="top" title="Top matches" hint="Highest-scoring candidates still at the first stages, across all open jobs." href="/app/candidates" hrefLabel="Open all candidates" className="h-full">
          {o.top.length === 0 ? (
            <EmptyState
              title="No scored candidates waiting for review"
              description="Scored applications in early pipeline stages will appear here automatically."
              actionHref="/app/candidates"
              actionLabel="View candidates"
            />
          ) : (
            <ol className="divide-y divide-line">
              {o.top.map((t) => (
                <li key={t.applicationId} className="flex min-h-14 items-start justify-between gap-3 py-3.5">
                  <div className="min-w-0 space-y-0.5">
                    <Link href={`/app/candidates/${t.candidateId}`} className="font-medium hover:underline">{t.name}</Link>
                    <p className="text-xs text-ink-muted">{t.jobTitle} · {t.stageName}</p>
                    <p className={`text-xs font-medium ${t.missingMustHaves.length ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {t.missingMustHaves.length ? `Missing: ${t.missingMustHaves.join(", ")}` : "All must-haves met"}
                    </p>
                  </div>
                  <ScoreBadge score={t.score} />
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card id="by-job" title="Match by job" hint="How well each open job's CVs fit its requirements." href="/app/jobs" hrefLabel="Open all jobs" className="mt-6">
        {jobs.length === 0 ? (
          <EmptyState
            title="No published jobs yet"
            description="Publish a job to start tracking CV match scores and must-have coverage."
            actionHref={hr ? "/app/jobs/new" : "/app/jobs"}
            actionLabel={hr ? "Create a job" : "View jobs"}
          />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[46rem] text-sm">
              <caption className="sr-only">Resume match by active job</caption>
              <thead className="bg-surface-muted text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Job</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Applicants</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">CVs scored</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Average</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Median</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Meet must-haves</th>
                  <th scope="col" className="px-5 py-3 font-medium sm:px-6">Spread</th>
                </tr>
              </thead>
              <tbody>
                {o.jobs.map((j) => (
                  <tr key={j.id} className="min-h-12 border-t border-line align-middle">
                    <th scope="row" className="px-5 py-3.5 text-left font-normal sm:px-6">
                      <Link href={`/app/jobs/${j.id}/insights`} className="font-medium hover:underline">{j.title}</Link>
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {j.location && <>{j.location} · </>}
                        <Link href={`/app/jobs/${j.id}/pipeline`} className="font-medium text-accent-ink underline-offset-2 hover:underline dark:text-accent">Pipeline</Link>
                      </span>
                    </th>
                    <td className="px-3 py-3.5 text-right tabular-nums">{applicantsOf.get(j.id) ?? j.applicants}</td>
                    {j.hasCriteria ? (
                      <>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {j.scored}
                          {j.unread > 0 && <span className="block text-xs text-amber-800 dark:text-amber-300">{j.unread} not read yet</span>}
                        </td>
                        <td className="px-3 py-3.5 text-right">{j.average === null ? "–" : <ScoreBadge score={j.average} />}</td>
                        <td className="px-3 py-3.5 text-right tabular-nums">{j.median === null ? "–" : `${j.median}%`}</td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {j.mustHave.scored ? <>{j.mustHave.met} of {j.mustHave.scored}</> : <span className="text-ink-muted">none set</span>}
                        </td>
                        <td className="px-5 py-3.5 sm:px-6"><Spread bands={j.bands} /></td>
                      </>
                    ) : (
                      <td colSpan={5} className="px-3 py-3.5 text-ink-muted">
                        <Badge tone="warning">No requirements</Badge>{" "}
                        {hr && <Link href={`/app/jobs/${j.id}/insights`} className="font-medium text-accent-ink underline dark:text-accent">Set requirements</Link>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {o.scored > 0 && (
          <p className="mt-4 flex flex-wrap gap-4 text-xs text-ink-muted">
            <span><Swatch c={BAND.high.fill} />High: 70% or more</span>
            <span><Swatch c={BAND.mid.fill} />Mid: 40–69%</span>
            <span><Swatch c={BAND.low.fill} />Low: under 40%</span>
          </p>
        )}
      </Card>
    </main>
  );
}

/**
 * One colour set for the match bands everywhere on this page, matching the
 * score badges: green high, amber mid, grey low. `fill` for bars and swatches;
 * bars are decorative and never carry text.
 */
const BAND = {
  high: { fill: "bg-emerald-600" },
  mid: { fill: "bg-amber-400" },
  low: { fill: "bg-zinc-400" },
} as const;

const Swatch = ({ c }: { c: string }) => <span aria-hidden className={`mr-1 inline-block h-2 w-3 rounded-full align-middle ${c}`} />;

/** Share of scored CVs in each band; the counts are written out, the bar is decoration. */
function Spread({ bands }: { bands: Bands }) {
  const total = bands.high + bands.mid + bands.low;
  if (!total) return <span className="text-ink-muted">–</span>;
  const w = (n: number) => `${(100 * n) / total}%`;
  return (
    <div className="min-w-32">
      <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-surface-muted">
        <div className={BAND.high.fill} style={{ width: w(bands.high) }} />
        <div className={BAND.mid.fill} style={{ width: w(bands.mid) }} />
        <div className={BAND.low.fill} style={{ width: w(bands.low) }} />
      </div>
      <p className="mt-1 text-xs tabular-nums text-ink-muted">
        {bands.high} high · {bands.mid} mid · {bands.low} low
      </p>
    </div>
  );
}
