import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import { hasCriteria, readCriteria, scoreAcrossJobs, type AppScore, type JobCriteria } from "@/lib/resume/scores";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { sourceLabel, StageBadge } from "./stage-badge";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODE: Record<string, string> = { in_person: "In person", video: "Video", phone: "Phone" };
// The match filter scores every application that passes the other filters, newest first, up to this many.
const MATCH_SCAN = 1500;
const MATCH = { high: "High (70+)", mid: "Mid (40–69)", low: "Low (under 40)", unscored: "Not scored" } as const;
type MatchBand = keyof typeof MATCH;
const isBand = (v: string): v is MatchBand => v in MATCH;

/** Which band an application's score falls in; "unscored" when there's no score to show. */
function bandOf(score: AppScore | undefined, scored: boolean): MatchBand {
  const overall = scored ? score?.card?.overall : undefined;
  if (overall == null) return "unscored";
  return overall >= 70 ? "high" : overall >= 40 ? "mid" : "low";
}

type Props = PageProps<"/app/candidates">;
type Row = {
  id: string;
  candidate_id: string;
  submitted_at: string;
  source: string;
  stage_id: string;
  job_id: string;
  resume_file_id: string | null;
  candidates: { full_name: string; email: string } | null;
  jobs: { title: string } | null;
  pipeline_stages: { name: string; kind: string } | null;
};

export default function CandidatesPage(props: Props) {
  return (
    <main>
      <h1 className="text-[28px] font-medium leading-tight tracking-tight">Candidates</h1>
      <Suspense fallback={<CandidatesSkeleton />}>
        <Candidates searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Candidates({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const jobId = UUID.test(first(params.job)) ? first(params.job) : "";
  const stageId = UUID.test(first(params.stage)) ? first(params.stage) : "";
  // Keep letters, digits and email punctuation; everything else would need
  // escaping inside a PostgREST filter.
  const q = first(params.q).replace(/[^\p{L}\p{N}@.+\-' ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  const poolOnly = first(params.pool) === "1";
  const page = Math.max(1, Math.min(1000, Number.parseInt(first(params.page), 10) || 1));
  const match = isBand(first(params.match)) ? (first(params.match) as MatchBand) : "";

  const m = await requireMembership();
  await connection(); // "now" is request time (next interview, "Present" in CVs)
  const supabase = await createClient();

  // Talent pool: candidates with an active (not withdrawn) talent-pool consent. RLS: HR only.
  const { data: poolRows } = await supabase.from("consent_records").select("candidate_id")
    .eq("org_id", m.orgId).eq("purpose", "talent_pool").is("withdrawn_at", null);
  const inPool = new Set((poolRows ?? []).map((r) => r.candidate_id as string));

  let list = supabase
    .from("applications")
    .select(
      "id, candidate_id, submitted_at, source, stage_id, job_id, resume_file_id, candidates!inner(full_name, email), jobs(title), pipeline_stages(name, kind)",
      { count: "exact" },
    )
    .eq("org_id", m.orgId)
    .order("submitted_at", { ascending: false });
  // With a match filter, every candidate row has to be scored before paging; without one, the database pages.
  list = match ? list.limit(MATCH_SCAN) : list.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (jobId) list = list.eq("job_id", jobId);
  if (stageId) list = list.eq("stage_id", stageId);
  if (poolOnly) list = list.in("candidate_id", inPool.size ? [...inPool] : ["00000000-0000-0000-0000-000000000000"]);
  if (q) list = list.or(`full_name.ilike."%${q}%",email.ilike."%${q}%"`, { referencedTable: "candidates" });

  // Stage counts for the chips follow the job filter (not search or stage).
  let countsQuery = supabase.from("applications").select("stage_id").eq("org_id", m.orgId).limit(10000);
  if (jobId) countsQuery = countsQuery.eq("job_id", jobId);

  const [rows, stages, jobs, counts] = await Promise.all([
    list,
    supabase.from("pipeline_stages").select("id, name, kind").eq("org_id", m.orgId).order("position"),
    supabase.from("jobs").select("id, title, status, keywords, requirements").eq("org_id", m.orgId).neq("status", "draft").order("updated_at", { ascending: false }),
    countsQuery,
  ]);
  for (const r of [rows, stages, jobs, counts]) if (r.error) throw r.error;

  const countByStage = new Map<string, number>();
  for (const a of counts.data ?? []) countByStage.set(a.stage_id, (countByStage.get(a.stage_id) ?? 0) + 1);
  const totalInScope = counts.data?.length ?? 0;
  const jobList = jobs.data ?? [];
  const openJobs = jobList.filter((j) => j.status === "published").length;

  // Match: each application scored on its own job's keywords and requirements (an aid, not a decision).
  const now = new Date();
  const criteriaOf = new Map<string, JobCriteria | undefined>(
    jobList.map((j) => { const c = readCriteria(j); return [j.id, hasCriteria(c) ? c : undefined]; }),
  );
  const fetched = (rows.data ?? []) as unknown as Row[];
  const scores = await scoreAcrossJobs(supabase, fetched, (a) => criteriaOf.get(a.job_id), now);
  const kept = match ? fetched.filter((a) => bandOf(scores.get(a.id), !!criteriaOf.get(a.job_id)) === match) : fetched;
  const data = match ? kept.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : kept;
  const total = match ? kept.length : rows.count ?? 0;
  // Only the newest MATCH_SCAN were scored; say so rather than pretend the count is complete.
  const truncated = !!match && fetched.length >= MATCH_SCAN;

  // Next step: the earliest scheduled interview that hasn't ended yet. RLS limits hiring managers to their jobs.
  const [interviews] = await Promise.all([
    data.length
      ? supabase.from("interviews").select("application_id, scheduled_at, mode")
        .eq("org_id", m.orgId).eq("status", "scheduled").gte("ends_at", now.toISOString())
        .in("application_id", data.map((a) => a.id)).order("scheduled_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (interviews.error) throw interviews.error;
  const nextInterview = new Map<string, { scheduled_at: string; mode: string }>();
  for (const i of interviews.data ?? []) if (!nextInterview.has(i.application_id)) nextInterview.set(i.application_id, i);

  const href = (next: Record<string, string>) => {
    const sp = new URLSearchParams();
    const merged = { job: jobId, stage: stageId, q, pool: poolOnly ? "1" : "", match, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/app/candidates?${s}` : "/app/candidates";
  };
  const filtered = !!(jobId || stageId || q || poolOnly || match);
  // Names of the active filters, for the no-results message: "Interview" + "Staff Nurse".
  const activeFilters = [
    q && `“${q}”`,
    jobId && jobList.find((j) => j.id === jobId)?.title,
    stageId && (stages.data ?? []).find((s) => s.id === stageId)?.name,
    poolOnly && "Talent pool",
    match && `${MATCH[match]} match`,
  ].filter(Boolean) as string[];

  const tz = m.orgTimezone;
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const todayYmd = ymd(now);
  const time = (d: Date) => new Intl.DateTimeFormat("en-MY", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  const when = (iso: string) => {
    const d = new Date(iso);
    return ymd(d) === todayYmd ? `Today, ${time(d)}` : `${formatDate(iso, tz)}, ${time(d)}`;
  };

  return (
    <>
      <p className="mt-1.5 text-ink-muted">
        {filtered
          ? `${total.toLocaleString("en-MY")} ${total === 1 ? "application matches" : "applications match"} these filters.`
          : `${total.toLocaleString("en-MY")} ${total === 1 ? "application" : "applications"} across ${openJobs.toLocaleString("en-MY")} open ${openJobs === 1 ? "job" : "jobs"}.`}
      </p>

      <form method="get" action="/app/candidates" role="search" aria-label="Filter candidates" className="mt-6 flex flex-wrap items-center gap-2 sm:gap-3">
        <label className={`${field} min-w-0 flex-1 basis-full sm:basis-64 sm:flex-none lg:w-80`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
          <span className="text-ink-muted">Search</span>
          <input name="q" type="search" defaultValue={q} placeholder="Name or email" autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-muted focus:outline-none" />
        </label>
        <label className={`${field} min-w-0 flex-1 basis-full sm:basis-auto sm:flex-none`}>
          <span className="text-ink-muted">Job</span>
          <select name="job" defaultValue={jobId} className="min-w-0 max-w-56 flex-1 cursor-pointer bg-transparent font-medium text-ink focus:outline-none">
            <option value="">All jobs</option>
            {jobList.map((j) => (
              <option key={j.id} value={j.id}>{j.title}{j.status !== "published" ? ` (${j.status})` : ""}</option>
            ))}
          </select>
        </label>
        <label className={`${field} min-w-0 flex-1 basis-full sm:basis-auto sm:flex-none`}>
          <span className="text-ink-muted">Match</span>
          <select name="match" defaultValue={match} className="min-w-0 flex-1 cursor-pointer bg-transparent font-medium text-ink focus:outline-none">
            <option value="">Any</option>
            {Object.entries(MATCH).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {stageId && <input type="hidden" name="stage" value={stageId} />}
        {isHr(m) && (
          <label className={`${field} cursor-pointer`}>
            <input type="checkbox" name="pool" value="1" defaultChecked={poolOnly} className="size-4 accent-accent" />
            Talent pool only
          </label>
        )}
        <button className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-ink px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          Apply filters
        </button>
        {filtered && (
          <Link href="/app/candidates" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            Clear filters
          </Link>
        )}
      </form>

      {truncated && (
        <p className="mt-3 text-sm text-ink-muted">
          The match filter checked the newest {MATCH_SCAN.toLocaleString("en-MY")} applications. Narrow by job or stage to include older ones.
        </p>
      )}

      <nav aria-label="Stage" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <StageChip href={href({ stage: "", page: "" })} active={!stageId} label="All stages" count={totalInScope} />
        {(stages.data ?? []).map((s) => (
          <StageChip key={s.id} href={href({ stage: s.id, page: "" })} active={s.id === stageId}
            label={s.name} count={countByStage.get(s.id) ?? 0} />
        ))}
      </nav>

      <section aria-label="Applications" className="mt-5">
        {data.length === 0 ? (
          filtered ? (
            <EmptyState
              title="No one matches these filters"
              description={`${activeFilters.join(" + ")} found nobody. Try a different name, or clear the filters to see everyone.`}
              actionHref="/app/candidates"
              actionLabel="Clear filters"
            />
          ) : (
            <EmptyState
              title="No candidates yet"
              description="Publish a job and applications will show up here as soon as someone applies."
              actionHref={isHr(m) ? "/app/jobs/new" : undefined}
              actionLabel={isHr(m) ? "Create a job" : undefined}
            />
          )
        ) : (
          <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <caption className="sr-only">Candidate applications, newest first</caption>
                <thead className="bg-surface-muted text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-medium sm:px-6">Candidate</th>
                    <th scope="col" className="px-4 py-3 font-medium">Job</th>
                    <th scope="col" className="px-4 py-3 font-medium">Stage</th>
                    <th scope="col" className="px-4 py-3 font-medium">Next step</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Match</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium sm:px-6">Applied</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.map((a) => {
                    const kind = a.pipeline_stages?.kind ?? "";
                    const next = nextInterview.get(a.id);
                    return (
                      <tr key={a.id} className="transition-colors hover:bg-surface-muted/50">
                        <th scope="row" className="h-16 px-5 py-3 text-left font-normal sm:px-6">
                          <Link href={`/app/candidates/${a.candidate_id}#application-${a.id}`}
                            className="font-medium text-ink underline-offset-4 hover:text-accent-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                            {a.candidates?.full_name}
                          </Link>
                          {inPool.has(a.candidate_id) && <span className="ml-2"><Badge tone="success">Talent pool</Badge></span>}
                          <p className="mt-0.5 text-xs text-ink-muted">{a.candidates?.email}</p>
                        </th>
                        <td className="px-4 py-3">{a.jobs?.title}</td>
                        <td className="px-4 py-3">
                          {a.pipeline_stages && <StageBadge name={a.pipeline_stages.name} kind={kind} />}
                        </td>
                        <td className="px-4 py-3">
                          {next ? (
                            <span className="whitespace-nowrap tabular-nums">{when(next.scheduled_at)} · {MODE[next.mode] ?? next.mode}</span>
                          ) : kind === "interview" ? (
                            <Badge tone="warning">Needs a time</Badge>
                          ) : (
                            <span className="text-ink-muted">—<span className="sr-only">No interview scheduled</span></span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Match score={scores.get(a.id)} scored={!!criteriaOf.get(a.job_id)} />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right sm:px-6">
                          <span className="tabular-nums">{formatDate(a.submitted_at, tz)}</span>
                          <p className="mt-0.5 text-xs text-ink-muted">via {sourceLabel(a.source)}</p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-line px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <span className="tabular-nums text-ink-muted">
                Showing {((page - 1) * PAGE_SIZE + 1).toLocaleString("en-MY")}–{Math.min((page - 1) * PAGE_SIZE + data.length, total).toLocaleString("en-MY")} of {total.toLocaleString("en-MY")}
              </span>
              <span className="text-ink-muted">Match scores help you sort — they are not a decision.</span>
              {total > PAGE_SIZE && (
                <nav aria-label="Pages" className="flex gap-2">
                  {page > 1 && <Link href={href({ page: String(page - 1) })} className={pageBtn}>Previous</Link>}
                  {page * PAGE_SIZE < total && <Link href={href({ page: String(page + 1) })} className={pageBtn}>Next</Link>}
                </nav>
              )}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

const field =
  "flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:border-ink-muted/40";
const pageBtn =
  "inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-medium transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** "89 · High": the band is written out so the badge never relies on colour alone. */
function Match({ score, scored }: { score: AppScore | undefined; scored: boolean }) {
  if (!scored) return <span className="text-xs text-ink-muted">Not scored</span>;
  if (score?.state === "empty" || score?.state === "failed") return <Badge>No CV text</Badge>;
  const overall = score?.card?.overall;
  if (overall == null) return <span className="text-xs text-ink-muted">{score?.state === "none" ? "No CV" : "CV not read yet"}</span>;
  const [tone, band] = overall >= 70 ? (["success", "High"] as const) : overall >= 40 ? (["warning", "Mid"] as const) : (["neutral", "Low"] as const);
  return <Badge tone={tone}>{overall} · {band}<span className="sr-only"> match</span></Badge>;
}

function StageChip({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link href={href} aria-current={active ? "true" : undefined}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-ink-inverse">
      {label} <span className="tabular-nums opacity-75">{count.toLocaleString("en-MY")}</span>
    </Link>
  );
}

/** Same shape as the real page: summary, filter pills, stage chips and table rows. */
function CandidatesSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse">
      <span className="sr-only">Loading candidates…</span>
      <div className="mt-3 h-4 w-72 max-w-full rounded-full bg-surface-muted" />
      <div className="mt-6 flex flex-wrap gap-3">
        <div className="h-11 w-full rounded-full bg-surface-muted sm:w-80" />
        <div className="h-11 w-44 rounded-full bg-surface-muted" />
        <div className="h-11 w-32 rounded-full bg-surface-muted" />
      </div>
      <div className="mt-4 flex gap-2">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-11 w-24 rounded-full bg-surface-muted" />)}
      </div>
      <div className="mt-5 overflow-hidden rounded-3xl border border-line bg-surface">
        <div className="h-10 bg-surface-muted" />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex h-16 items-center gap-6 border-t border-line px-6">
            <div className="w-40 space-y-2"><div className="h-3 w-32 rounded-full bg-surface-muted" /><div className="h-2.5 w-40 rounded-full bg-surface-muted" /></div>
            <div className="hidden h-3 w-36 rounded-full bg-surface-muted sm:block" />
            <div className="h-5 w-20 rounded-full bg-surface-muted" />
            <div className="ml-auto h-5 w-16 rounded-full bg-surface-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
