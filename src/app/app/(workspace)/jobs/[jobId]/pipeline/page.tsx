import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import { memberName } from "@/lib/notes/mentions";
import { hasCriteria, readCriteria, scoreApplications, type AppScore } from "@/lib/resume/scores";
import { createClient } from "@/lib/supabase/server";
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
};

/** Request-time data (this page is dynamic): days in stage are as of now. */
function toCards(rows: Row[], timeZone: string, scores: Map<string, AppScore>): BoardCard[] {
  const now = Date.now();
  return rows.map((a) => {
    const c = a.candidates as { full_name: string; email: string } | null;
    return {
      id: a.id,
      candidateId: a.candidate_id,
      stageId: a.stage_id,
      name: c?.full_name ?? "Unknown",
      email: c?.email ?? "",
      applied: formatDate(a.submitted_at, timeZone),
      daysInStage: Math.max(0, Math.floor((now - Date.parse(a.stage_changed_at)) / DAY)),
      score: scores.get(a.id)?.card?.overall ?? null,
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
    supabase.from("jobs").select("id, title, status, automations_paused, keywords, requirements").eq("id", jobId).eq("org_id", m.orgId).maybeSingle(),
    supabase.from("pipeline_stages").select("id, name, kind").eq("org_id", m.orgId).order("position"),
    supabase
      .from("applications")
      .select("id, candidate_id, stage_id, submitted_at, stage_changed_at, resume_file_id, candidates(full_name, email)")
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
  const cards = toCards(appsRes.data ?? [], m.orgTimezone, scores);
  const members = (membersRes.data ?? []).map((x) => ({ id: x.user_id, name: memberName(x) }));

  return (
    <main>
      <Link href={`/app/jobs/${job.id}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-medium text-ink-muted transition-colors hover:text-ink">← Job details</Link>
      <div className="mb-6 mt-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-medium leading-tight tracking-tight sm:text-3xl">{job.title}: pipeline</h1>
        <span className="flex flex-wrap gap-2 text-sm">
          <Link href={`/app/jobs/${job.id}/insights`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-medium transition-colors outline-offset-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">Resume insights</Link>
          <Link href={`/app/candidates?job=${job.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-medium transition-colors outline-offset-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">List view</Link>
        </span>
      </div>
      {job.automations_paused && (
        <p role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Automatic emails are paused for this job. Moving candidates will not email them.
        </p>
      )}
      <Board jobId={job.id} stages={stagesRes.data ?? []} cards={cards} members={members} canMove={isHr(m)} />
    </main>
  );
}
