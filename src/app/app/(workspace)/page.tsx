import { Fragment, Suspense, type ReactNode } from "react";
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
    .select("id, application_id, scheduled_at, ends_at, mode, location, applications(candidate_id, candidates(full_name), jobs(title))")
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
  // Today in the organisation's time zone: "Thursday · 17 Dec 2026" above the title.
  const now = new Date();
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-MY", { timeZone: m.orgTimezone, ...o }).format(d);
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: m.orgTimezone }).format(d);
  const today = {
    label: `${fmt(now, { weekday: "long" })} · ${fmt(now, { day: "numeric", month: "short", year: "numeric" })}`,
    iso: todayYmd, // YYYY-MM-DD
  };
  const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "–");

  const scoredTotal = o.bands.high + o.bands.mid + o.bands.low;
  const attentionCount = [o.unread > 0, o.unreadable > 0, o.jobsWithoutCriteria.length > 0].filter(Boolean).length;
  const attention = attentionCount > 0;

  // Agenda: interviews in time order, with a "Now" line before the first one that hasn't started.
  const agenda = upcoming.map((i) => {
    const start = new Date(i.scheduled_at);
    const end = i.ends_at ? new Date(i.ends_at) : null;
    const app = i.applications as unknown as { candidate_id: string; candidates: { full_name: string } | null; jobs: { title: string } | null } | null;
    return {
      id: i.id, applicationId: i.application_id, start, isToday: ymd(start) === todayYmd,
      minutes: end ? Math.round((end.getTime() - start.getTime()) / 60000) : null,
      mode: { in_person: "In person", video: "Video", phone: "Phone" }[i.mode as string] ?? "Interview",
      location: i.location as string | null,
      candidateId: app?.candidate_id, name: app?.candidates?.full_name ?? "Candidate", jobTitle: app?.jobs?.title ?? "",
    };
  });
  const interviewsToday = agenda.filter((i) => i.isToday).length;
  const nowIndex = agenda.some((i) => i.isToday) ? agenda.findIndex((i) => i.start > now) : -2;
  const nowAt = nowIndex === -1 ? agenda.length : nowIndex; // -1: every listed interview has started

  // One sentence for the whole day, before any figures.
  const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-MY")} ${n === 1 ? one : many}`;
  const summary = [
    interviewsToday ? plural(interviewsToday, "interview today", "interviews today") : "no interviews today",
    newTodayCount ? plural(newTodayCount, "new application", "new applications") : "no new applications yet",
    attention ? plural(attentionCount, "thing that needs you", "things that need you") : "nothing waiting on you",
  ];
  const summaryText = `${summary[0][0].toUpperCase()}${summary[0].slice(1)}, ${summary[1]} and ${summary[2]}.`;

  return (
    <main>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            <time dateTime={today.iso}>{today.label}</time>
          </p>
          {/* What this page is (today's overview), not a greeting to the company. */}
          <h1 className="mt-1.5 text-[28px] font-medium leading-tight tracking-tight text-balance">Today at {m.orgName}</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{summaryText}</p>
        </div>
        {/* Candidates is already in the main nav and the first figure below. */}
        {hr && (
          <Link
            href="/app/jobs/new"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse outline-offset-2 transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-accent sm:self-auto"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M10 4v12M4 10h12" /></svg>
            New job
          </Link>
        )}
      </div>

      {/* Row 2: what to do today first: the interview agenda (7 cols) beside the teal
          Needs attention panel (5 cols), stretched to equal height. On a phone, interviews come first. */}
      <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <Card id="interviews" title="Upcoming interviews" hint={`Times are ${(m.orgTimezone.split("/").pop() ?? m.orgTimezone).replace(/_/g, " ")} time. Candidates in the Interview stage without a time are listed last.`}
          href={interviewsHref} hrefLabel={interviewStages.length === 1 ? "Open candidates in the Interview stage" : "Open all candidates"} className="h-full lg:col-span-7">
          {agenda.length === 0 && unscheduledInterviews.length === 0 ? (
            <EmptyState
              title="No interviews scheduled"
              description="Move a candidate to the Interview stage or open a candidate profile to schedule one."
              actionHref="/app/candidates"
              actionLabel="Browse candidates"
            />
          ) : (
            <ol className="-my-1">
              {agenda.map((i, idx) => (
                <Fragment key={i.id}>
                  {idx === nowAt && <NowLine label={fmt(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} />}
                  <li className="grid min-h-16 grid-cols-[4.5rem_1fr] items-center gap-x-3 border-t border-line py-3 first:border-t-0 sm:grid-cols-[4.5rem_1fr_auto] sm:gap-x-4">
                    <p className="tabular-nums">
                      <span className="sr-only">{fmt(i.start, { day: "numeric", month: "short", year: "numeric" })}, </span>
                      <span className="block text-[15px] font-medium leading-tight">{fmt(i.start, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</span>
                      <span aria-hidden className="block text-xs text-ink-muted">{i.isToday ? "Today" : fmt(i.start, { weekday: "short", day: "numeric", month: "short" })}</span>
                    </p>
                    <div className="flex min-w-0 items-center gap-3">
                      <Initials name={i.name} />
                      <div className="min-w-0">
                        <Link href={`/app/candidates/${i.candidateId}#application-${i.applicationId}`}
                          className="rounded font-medium outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">{i.name}</Link>
                        <p className="mt-0.5 truncate text-xs text-ink-muted">
                          {i.jobTitle}{i.location ? ` · ${i.location}` : ""}{i.minutes ? ` · ${i.minutes} min` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="col-start-2 mt-2 sm:col-start-auto sm:mt-0"><Badge tone="info">{i.mode}</Badge></div>
                  </li>
                </Fragment>
              ))}
              {nowAt === agenda.length && agenda.length > 0 && <NowLine label={fmt(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} />}
              {unscheduledInterviews.map((a) => (
                <li key={`pending-${a.id}`} className="grid min-h-16 grid-cols-[4.5rem_1fr] items-center gap-x-3 border-t border-dashed border-line py-3 first:border-t-0 sm:grid-cols-[4.5rem_1fr_auto] sm:gap-x-4">
                  {/* No date yet: a dash where scheduled rows show the time. */}
                  <p className="text-[15px] text-ink-muted"><span aria-hidden>—</span><span className="sr-only">No time set</span></p>
                  <div className="flex min-w-0 items-center gap-3">
                    <Initials name={a.name} dashed />
                    <div className="min-w-0">
                      <Link href={`/app/candidates/${a.candidateId}#application-${a.id}`}
                        className="rounded font-medium outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">{a.name}</Link>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">{jobTitleOf.get(a.jobId) ?? "Open role"} · {a.stageName} · no time set yet</p>
                    </div>
                  </div>
                  {/* One control that names the action (and so the state). */}
                  <Link href={`/app/candidates/${a.candidateId}#application-${a.id}`}
                    className="col-start-2 mt-2 inline-flex min-h-11 items-center gap-1.5 justify-self-start rounded-full border border-line bg-surface px-4 text-sm font-medium text-accent-ink outline-offset-2 transition-colors hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent sm:col-start-auto sm:mt-0 dark:text-accent">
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

        {/* The brand teal marks the one panel to act on: each item leads with its own count
            (CVs and jobs are not added together), says what's wrong and where, and offers one verb. */}
        <section aria-labelledby="attention" className="flex h-full flex-col rounded-3xl bg-band p-5 text-band-ink shadow-card sm:p-6 lg:col-span-5">
          <h2 id="attention" className="text-xl font-medium leading-snug tracking-tight">Needs attention</h2>
          {attention && <p className="mt-1 text-sm leading-relaxed">Clear these so every candidate gets a complete match score.</p>}
          {!attention ? (
            <p className="mt-5 rounded-2xl bg-band-strong p-4 text-sm leading-relaxed">Nothing right now. Every CV for an open job has been read and scored.</p>
          ) : (
            <ul className="mt-5 space-y-2.5 text-sm leading-relaxed [&_a:not([data-btn])]:rounded [&_a:not([data-btn])]:font-medium [&_a:not([data-btn])]:underline [&_a:not([data-btn])]:underline-offset-2 [&_a:not([data-btn])]:hover:decoration-2 [&_a]:outline-offset-2 [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-band-ink">
              {o.unread > 0 && (() => {
                const list = o.jobs.filter((j) => j.unread);
                return (
                  <Task count={o.unread} title={o.unread === 1 ? "CV not read yet" : "CVs not read yet"}
                    action={list.length === 1 ? { href: `/app/jobs/${list[0].id}/insights`, label: "Read CVs", sr: ` for ${list[0].title}` } : undefined}>
                    Open the job&apos;s insights and choose Read CVs:{" "}
                    {list.map((j, i) => <span key={j.id}>{i > 0 && ", "}<Link href={`/app/jobs/${j.id}/insights`}>{j.title}</Link> ({j.unread})</span>)}
                  </Task>
                );
              })()}
              {o.unreadable > 0 && (
                <Task count={o.unreadable} title={o.unreadable === 1 ? "CV has no readable text" : "CVs have no readable text"}>
                  Often a scanned image, so {o.unreadable === 1 ? "it isn't" : "they aren't"} scored. Open the file to read {o.unreadable === 1 ? "it" : "them"}:{" "}
                  {o.jobs.filter((j) => j.unreadable).map((j, i) => (
                    <span key={j.id}>{i > 0 && ", "}<Link href={`/app/candidates?job=${j.id}`}>{j.title}</Link> ({j.unreadable})</span>
                  ))}
                </Task>
              )}
              {o.jobsWithoutCriteria.length > 0 && (
                <Task count={o.jobsWithoutCriteria.length} title={o.jobsWithoutCriteria.length === 1 ? "Open job without requirements" : "Open jobs without requirements"}
                  action={hr && o.jobsWithoutCriteria.length === 1 ? { href: `/app/jobs/${o.jobsWithoutCriteria[0].id}/insights`, label: "Add", sr: ` requirements to ${o.jobsWithoutCriteria[0].title}`, outline: true } : undefined}>
                  So {o.jobsWithoutCriteria.length === 1 ? "its CVs" : "their CVs"} can&apos;t be scored yet:{" "}
                  {o.jobsWithoutCriteria.map((j, i) => (
                    <span key={j.id}>{i > 0 && ", "}{hr ? <Link href={`/app/jobs/${j.id}/insights`}>{j.title}</Link> : j.title}</span>
                  ))}
                </Task>
              )}
            </ul>
          )}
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
          hint={`${scoredTotal} ${scoredTotal === 1 ? "CV" : "CVs"} scored across open jobs. Scores help you sort and compare — they are not a decision.${truncated ? ` Based on the latest ${APP_LIMIT.toLocaleString("en-MY")} applications.` : ""}`}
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
            <div className="flex flex-1 flex-col gap-6">
              {/* Widths are the true shares, with the share printed inside when there's room.
                  The bar repeats the tiles below, so it is hidden from screen readers. */}
              <div aria-hidden className="flex h-11 gap-1 overflow-hidden rounded-xl text-[13px] font-semibold tabular-nums">
                {(["high", "mid", "low"] as const).map((b) => o.bands[b] > 0 && (
                  <div key={b} className={`flex min-w-2 basis-0 items-center px-3 ${BAND[b].fill} ${BAND[b].text}`} style={{ flexGrow: o.bands[b] }}>
                    {o.bands[b] / scoredTotal >= 0.1 && pct(o.bands[b], scoredTotal)}
                  </div>
                ))}
              </div>
              <dl className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3 sm:gap-3">
                {([["high", "success", "High · 70+"], ["mid", "warning", "Mid · 40–69"], ["low", "neutral", "Low · under 40"]] as const).map(([b, tone, label]) => (
                  <div key={b} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5 min-[480px]:flex-col min-[480px]:items-start min-[480px]:gap-0 min-[480px]:py-3">
                    <dt className="order-1 min-[480px]:mb-2"><span className="whitespace-nowrap"><Badge tone={tone}>{label}</Badge></span></dt>
                    <dd className="order-2 text-2xl font-light leading-none tabular-nums text-ink">{o.bands[b]}</dd>
                    <dd className="order-3 ml-auto text-xs tabular-nums text-ink-muted min-[480px]:ml-0 min-[480px]:mt-1">{pct(o.bands[b], scoredTotal)} of scored</dd>
                  </div>
                ))}
              </dl>
              {/* Average per job, so the spread above can be traced to a job. */}
              {o.jobs.some((j) => j.average !== null) && (
                <div>
                  <h3 className="text-sm font-medium">Average by job</h3>
                  <ul className="mt-2 space-y-1">
                    {o.jobs.filter((j) => j.average !== null).slice(0, 5).map((j) => (
                      <li key={j.id} className="grid min-h-9 grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 text-sm">
                        <span className="truncate">{j.title}</span>
                        <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-muted">
                          <span className="block h-full rounded-full bg-accent" style={{ width: `${j.average}%` }} />
                        </span>
                        <span className="text-right tabular-nums">{j.average}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>

        <Card id="top" title="Top matches waiting for review" hint="Highest-scoring candidates still at the first stages, across all open jobs." href="/app/candidates" hrefLabel="Open all candidates" className="h-full">
          {o.top.length === 0 ? (
            <EmptyState
              title="No scored candidates waiting for review"
              description="Scored applications in early pipeline stages will appear here automatically."
              actionHref="/app/candidates"
              actionLabel="View candidates"
            />
          ) : (
            <div className="relative -mx-5 -mb-5 overflow-x-auto sm:-mx-6 sm:-mb-6">
              <table className="w-full text-sm">
                <caption className="sr-only">Top matches waiting for review</caption>
                <thead className="bg-surface-muted text-left text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-medium sm:px-6">Candidate</th>
                    <th scope="col" className="px-3 py-3 font-medium">Must-haves</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium sm:px-6">Match</th>
                  </tr>
                </thead>
                <tbody>
                  {o.top.map((t) => (
                    <tr key={t.applicationId} className="border-t border-line align-middle">
                      <th scope="row" className="h-14 px-5 py-3 text-left font-normal sm:px-6">
                        <Link href={`/app/candidates/${t.candidateId}`} className="rounded font-medium outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">{t.name}</Link>
                        <span className="mt-0.5 block text-xs text-ink-muted">{t.jobTitle} · {t.stageName}</span>
                      </th>
                      <td className="px-3 py-3">
                        {t.missingMustHaves.length
                          ? <Badge tone="warning">Missing {t.missingMustHaves.length}</Badge>
                          : <Badge tone="success">All met</Badge>}
                        {t.missingMustHaves.length > 0 && <span className="mt-1 block max-w-28 truncate sm:max-w-48 text-xs text-ink-muted" title={t.missingMustHaves.join(", ")}>{t.missingMustHaves.join(", ")}</span>}
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6"><ScoreBadge score={t.score} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
          <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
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
  high: { fill: "bg-emerald-700", text: "text-white" },
  mid: { fill: "bg-amber-300", text: "text-ink" },
  low: { fill: "bg-zinc-300", text: "text-ink" },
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

/** Where "now" falls in the agenda: a turquoise rule with the current time. */
function NowLine({ label }: { label: string }) {
  return (
    <li aria-hidden className="flex items-center gap-2 py-1 text-xs font-semibold text-accent-ink dark:text-accent">
      <span className="tabular-nums">Now · {label}</span>
      <span className="h-0.5 flex-1 rounded-full bg-accent-bright" />
    </li>
  );
}

/** Initials in a soft teal circle (decorative: the name is written next to it). */
function Initials({ name, dashed = false }: { name: string; dashed?: boolean }) {
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${
      dashed ? "border border-dashed border-line text-ink-muted" : "bg-accent-soft text-accent-ink"}`}>
      {letters || "?"}
    </span>
  );
}

/** A Needs attention item: big count, what it is, where, and one optional verb. */
function Task({ count, title, action, children }: {
  count: number;
  title: string;
  action?: { href: string; label: string; sr: string; outline?: boolean };
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3.5 rounded-2xl bg-band-strong p-4">
      <span className="min-w-10 text-[32px] font-light leading-none tabular-nums">{count.toLocaleString("en-MY")}</span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5">{children}</p>
      </div>
      {action && (
        <Link href={action.href} data-btn
          className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors ${
            action.outline ? "border border-band-line text-band-ink hover:bg-band" : "bg-white text-brand-ink hover:bg-brand-soft"}`}>
          {action.label}<span className="sr-only">{action.sr}</span>
        </Link>
      )}
    </li>
  );
}
