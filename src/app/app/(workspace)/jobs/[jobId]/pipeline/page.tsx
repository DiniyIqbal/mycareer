import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import { shownStatus } from "@/lib/psychometrics/score";
import { memberName } from "@/lib/notes/mentions";
import { hasCriteria, readCriteria, scoreApplications, type AppScore } from "@/lib/resume/scores";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { PipelineSkeleton } from "@/components/ui/states";
import { Board, type BoardCard } from "./board";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 86_400_000;

type Props = PageProps<"/app/jobs/[jobId]/pipeline">;

type Row = {
  id: string;
  candidate_id: string;
  stage_id: string;
  submitted_at: string;
  stage_changed_at: string;
  resume_file_id: string | null;
  candidates: unknown;
  psychometric_assignments: unknown;
};

/** Request-time data (this page is dynamic): days in stage are as of now. */
function toCards(rows: Row[], timeZone: string, scores: Map<string, AppScore>, mustHaves: boolean): BoardCard[] {
  const now = Date.now();
  return rows.map((a) => {
    const c = a.candidates as { full_name: string; email: string } | null;
    // One per application (unique); PostgREST may return it as a list.
    const raw = a.psychometric_assignments as { status: string; due_at: string } | { status: string; due_at: string }[] | null;
    const psy = Array.isArray(raw) ? raw[0] : raw;
    return {
      id: a.id,
      candidateId: a.candidate_id,
      stageId: a.stage_id,
      name: c?.full_name ?? "Unknown",
      email: c?.email ?? "",
      applied: formatDate(a.submitted_at, timeZone),
      daysInStage: Math.max(0, Math.floor((now - Date.parse(a.stage_changed_at)) / DAY)),
      score: scores.get(a.id)?.card?.overall ?? null,
      // Must-haves are only reported when the job sets some and the CV was scored.
      missing: mustHaves && scores.get(a.id)?.card ? scores.get(a.id)!.card!.missingMustHaves : null,
      cv: scores.get(a.id)?.state ?? "none",
      psy: psy ? shownStatus(psy.status, psy.due_at, now) : null,
    };
  });
}

export default function PipelinePage(props: Props) {
  return (
    <Suspense fallback={<PipelineSkeleton />}>
      <Pipeline params={props.params} />
    </Suspense>
  );
}

async function Pipeline({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  if (!UUID.test(jobId)) notFound();

  const m = await requireMembership();
  const supabase = await createClient();
  const [jobRes, stagesRes, appsRes, membersRes] = await Promise.all([
    supabase.from("jobs").select("id, title, status, location, closes_at, automations_paused, keywords, requirements, psychometric_test_id").eq("id", jobId).eq("org_id", m.orgId).maybeSingle(),
    supabase.from("pipeline_stages").select("id, name, kind").eq("org_id", m.orgId).order("position"),
    supabase
      .from("applications")
      .select("id, candidate_id, stage_id, submitted_at, stage_changed_at, resume_file_id, candidates(full_name, email), psychometric_assignments(status, due_at)")
      .eq("job_id", jobId)
      .eq("org_id", m.orgId)
      .order("stage_changed_at", { ascending: true })
      .limit(2000),
    supabase.from("members").select("user_id, full_name, email").eq("org_id", m.orgId),
  ]);
  for (const r of [jobRes, stagesRes, appsRes, membersRes]) if (r.error) throw r.error;
  const job = jobRes.data;
  if (!job) notFound(); // also covers jobs a hiring manager is not assigned to

  const criteria = readCriteria(job);
  const scores = hasCriteria(criteria) ? await scoreApplications(supabase, appsRes.data ?? [], criteria, new Date()) : new Map<string, AppScore>();
  const r = criteria.requirements;
  const mustHaves = criteria.keywords.some((k) => k.required) || !!(r.experience?.required || r.education?.required || r.languages?.required);
  const cards = toCards(appsRes.data ?? [], m.orgTimezone, scores, mustHaves);
  const status = STATUS[job.status as string] ?? STATUS.draft;
  const closes = job.closes_at ? formatDate(job.closes_at, m.orgTimezone) : null;
  const members = (membersRes.data ?? []).map((x) => ({ id: x.user_id, name: memberName(x) }));

  const tab = "inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium outline-offset-[-2px] transition-colors focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <main>
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link href="/app/jobs" className="rounded underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent">Jobs</Link></li>
          <li aria-hidden>›</li>
          <li><Link href={`/app/jobs/${job.id}`} className="rounded underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent">{job.title}</Link></li>
        </ol>
      </nav>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[28px] font-medium leading-tight tracking-tight text-balance">{job.title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span>{[job.location as string | null, `${cards.length.toLocaleString("en-MY")} ${cards.length === 1 ? "candidate" : "candidates"}`, closes && `closes ${closes}`].filter(Boolean).join(" · ")}</span>
          </p>
        </div>
        <Link href={`/app/candidates?job=${job.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">
          <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M4 6h12M4 10h12M4 14h12" /></svg>
          List view
        </Link>
      </div>
      {/* The job's three views, with Pipeline current. */}
      <nav aria-label="Job" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        <Link href={`/app/jobs/${job.id}`} className={`${tab} border-transparent text-ink-muted hover:text-ink`}>Overview</Link>
        <Link href={`/app/jobs/${job.id}/pipeline`} aria-current="page" className={`${tab} border-accent text-ink`}>Pipeline</Link>
        <Link href={`/app/jobs/${job.id}/insights`} className={`${tab} border-transparent text-ink-muted hover:text-ink`}>Resume insights</Link>
      </nav>
      {job.automations_paused && (
        <p role="status" className="mt-4 rounded-2xl border border-amber-200 bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Automatic emails are paused for this job. Moving candidates will not email them.
        </p>
      )}
      <Board jobId={job.id} stages={stagesRes.data ?? []} cards={cards} members={members} canMove={isHr(m)} scored={hasCriteria(criteria)} mustHaves={mustHaves}
        hasQuestionnaire={!!job.psychometric_test_id} />
    </main>
  );
}

const STATUS: Record<string, { label: string; tone: "success" | "warning" | "neutral" }> = {
  published: { label: "Published", tone: "success" },
  draft: { label: "Draft", tone: "warning" },
  closed: { label: "Closed", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};
