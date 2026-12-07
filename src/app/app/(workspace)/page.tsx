import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { scoreTone } from "@/lib/resume/keywords";
import { buildOverview, type Bands, type OverviewApp } from "@/lib/resume/overview";
import { hasCriteria, readCriteria, scoreAcrossJobs, type JobCriteria } from "@/lib/resume/scores";
import { createClient } from "@/lib/supabase/server";

// Most recent applications to open jobs that are scored for the overview.
const APP_LIMIT = 1500;

// HR-01: totals come straight from the database on every request, scoped by
// RLS (hiring managers only see their assigned jobs and candidates). Resume
// match scores are worked out at request time from the stored CV text.
export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">Loading dashboard…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const m = await requireMembership();
  await connection(); // "now" (for "Present" in CVs) is request time
  const supabase = await createClient();
  const hr = isHr(m);

  const [candidates, jobsRes, stagesRes] = await Promise.all([
    supabase.from("candidates").select("id", { count: "exact", head: true }).eq("org_id", m.orgId),
    supabase
      .from("jobs")
      .select("id, title, location, keywords, requirements, applications(count)")
      .eq("org_id", m.orgId)
      .eq("status", "published")
      .order("published_at", { ascending: false }),
    supabase.from("pipeline_stages").select("id, name, kind").eq("org_id", m.orgId),
  ]);
  if (candidates.error) throw candidates.error;
  if (jobsRes.error) throw jobsRes.error;
  if (stagesRes.error) throw stagesRes.error;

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
  const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "–");

  return (
    <main>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Dashboard</h1>
      <dl className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Total candidates" value={<Link href="/app/candidates" className="hover:underline">{candidates.count ?? 0}</Link>} />
        <Stat label="Active jobs" value={jobs.length} />
        <Stat label="CVs scored" value={o.scored} note="Open jobs with requirements or keywords" />
        <Stat label="Average match" value={o.average === null ? "–" : `${o.average}%`} note={o.median === null ? undefined : `Median ${o.median}%`} />
        <Stat label="Meet all must-haves" value={o.mustHave.scored ? `${o.mustHave.met} of ${o.mustHave.scored}` : "–"}
          note={o.mustHave.scored ? pct(o.mustHave.met, o.mustHave.scored) : "No must-haves set"} />
      </dl>
      <p className="mb-10 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
        Match scores compare each CV with the job&apos;s requirements and keywords. They help you sort and compare — they are not a decision.
        {truncated && ` Based on the latest ${APP_LIMIT.toLocaleString("en-MY")} applications.`}
      </p>

      <section aria-labelledby="by-job" className="mb-10">
        <h2 id="by-job" className="mb-3 font-medium">Match by job</h2>
        {jobs.length === 0 ? (
          <p className="text-zinc-600 dark:text-zinc-400">No published jobs yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-[46rem] text-sm">
              <caption className="sr-only">Resume match by active job</caption>
              <thead className="bg-zinc-50 text-left text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Job</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Applicants</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">CVs scored</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Average</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Median</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Meet must-haves</th>
                  <th scope="col" className="px-4 py-2 font-medium">Spread</th>
                </tr>
              </thead>
              <tbody>
                {o.jobs.map((j) => (
                  <tr key={j.id} className="border-t border-zinc-200 align-top dark:border-zinc-800">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`/app/jobs/${j.id}/insights`} className="font-medium hover:underline">{j.title}</Link>
                      <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                        {j.location && <>{j.location} · </>}
                        <Link href={`/app/jobs/${j.id}/pipeline`} className="underline">Pipeline</Link>
                      </span>
                    </th>
                    <td className="px-3 py-3 text-right tabular-nums">{applicantsOf.get(j.id) ?? j.applicants}</td>
                    {j.hasCriteria ? (
                      <>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {j.scored}
                          {j.unread > 0 && <span className="block text-xs text-amber-800 dark:text-amber-300">{j.unread} not read yet</span>}
                        </td>
                        <td className="px-3 py-3 text-right">
                          {j.average === null ? "–" : <span className={`rounded-full px-2 py-0.5 font-semibold tabular-nums ${scoreTone(j.average)}`}>{j.average}%</span>}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{j.median === null ? "–" : `${j.median}%`}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {j.mustHave.scored ? <>{j.mustHave.met} of {j.mustHave.scored}</> : <span className="text-zinc-600 dark:text-zinc-400">none set</span>}
                        </td>
                        <td className="px-4 py-3"><Spread bands={j.bands} /></td>
                      </>
                    ) : (
                      <td colSpan={5} className="px-3 py-3 text-zinc-600 dark:text-zinc-400">
                        No requirements set.{" "}
                        {hr && <Link href={`/app/jobs/${j.id}/insights`} className="underline">Set requirements</Link>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {o.scored > 0 && (
          <p className="mt-2 flex flex-wrap gap-4 text-xs text-zinc-600 dark:text-zinc-400">
            <span><Swatch c="bg-emerald-500" />High: 70% or more</span>
            <span><Swatch c="bg-amber-400" />Mid: 40–69%</span>
            <span><Swatch c="bg-zinc-400 dark:bg-zinc-500" />Low: under 40%</span>
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="top" className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
          <h2 id="top" className="font-semibold">Top matches waiting for review</h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Highest-scoring candidates still at the first stages, across all open jobs.</p>
          {o.top.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">No scored candidates waiting for review.</p>
          ) : (
            <ol className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
              {o.top.map((t) => (
                <li key={t.applicationId} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/app/candidates/${t.candidateId}`} className="font-medium hover:underline">{t.name}</Link>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{t.jobTitle} · {t.stageName}</p>
                    <p className={`text-xs ${t.missingMustHaves.length ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {t.missingMustHaves.length ? `Missing: ${t.missingMustHaves.join(", ")}` : "All must-haves met"}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums ${scoreTone(t.score)}`}>
                    {t.score}%<span className="sr-only"> match</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="attention" className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
          <h2 id="attention" className="font-semibold">Needs attention</h2>
          {o.unread === 0 && o.unreadable === 0 && o.jobsWithoutCriteria.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">Nothing right now. Every CV for an open job has been read and scored.</p>
          ) : (
            <ul className="mt-4 space-y-3 text-sm">
              {o.unread > 0 && (
                <li>
                  <span className="font-medium">{o.unread} {o.unread === 1 ? "CV hasn't" : "CVs haven't"} been read yet.</span>{" "}
                  Open the job&apos;s insights and choose Read CVs:{" "}
                  {o.jobs.filter((j) => j.unread).map((j, i) => (
                    <span key={j.id}>{i > 0 && ", "}<Link href={`/app/jobs/${j.id}/insights`} className="underline">{j.title}</Link> ({j.unread})</span>
                  ))}
                </li>
              )}
              {o.unreadable > 0 && (
                <li>
                  <span className="font-medium">{o.unreadable} {o.unreadable === 1 ? "CV has" : "CVs have"} no readable text</span>{" "}
                  (often a scanned image), so {o.unreadable === 1 ? "it isn't" : "they aren't"} scored. Open the file to read {o.unreadable === 1 ? "it" : "them"}:{" "}
                  {o.jobs.filter((j) => j.unreadable).map((j, i) => (
                    <span key={j.id}>{i > 0 && ", "}<Link href={`/app/candidates?job=${j.id}`} className="underline">{j.title}</Link> ({j.unreadable})</span>
                  ))}
                </li>
              )}
              {o.jobsWithoutCriteria.length > 0 && (
                <li>
                  <span className="font-medium">{o.jobsWithoutCriteria.length} open {o.jobsWithoutCriteria.length === 1 ? "job has" : "jobs have"} no requirements</span>, so {o.jobsWithoutCriteria.length === 1 ? "its" : "their"} CVs aren&apos;t scored:{" "}
                  {o.jobsWithoutCriteria.map((j, i) => (
                    <span key={j.id}>{i > 0 && ", "}{hr ? <Link href={`/app/jobs/${j.id}/insights`} className="underline">{j.title}</Link> : j.title}</span>
                  ))}
                </li>
              )}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <dt className="text-sm text-zinc-600 dark:text-zinc-400">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold tabular-nums">{value}</dd>
      {note && <dd className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{note}</dd>}
    </div>
  );
}

const Swatch = ({ c }: { c: string }) => <span aria-hidden className={`mr-1 inline-block h-2 w-3 rounded-sm align-middle ${c}`} />;

/** Share of scored CVs in each band; the counts are written out, the bar is decoration. */
function Spread({ bands }: { bands: Bands }) {
  const total = bands.high + bands.mid + bands.low;
  if (!total) return <span className="text-zinc-600 dark:text-zinc-400">–</span>;
  const w = (n: number) => `${(100 * n) / total}%`;
  return (
    <div className="min-w-32">
      <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className="bg-emerald-500" style={{ width: w(bands.high) }} />
        <div className="bg-amber-400" style={{ width: w(bands.mid) }} />
        <div className="bg-zinc-400 dark:bg-zinc-500" style={{ width: w(bands.low) }} />
      </div>
      <p className="mt-1 text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
        {bands.high} high · {bands.mid} mid · {bands.low} low
      </p>
    </div>
  );
}
