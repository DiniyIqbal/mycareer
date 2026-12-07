import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { median, scoreTone, suggestKeywords, WEIGHT_LABEL, type Keyword } from "@/lib/resume/keywords";
import { readKeywords, scoreApplications, type AppScore } from "@/lib/resume/scores";
import { createClient } from "@/lib/supabase/server";
import { KeywordEditor } from "./keyword-editor";
import { ReadResumesButton } from "./read-button";

// Reading older resumes (a Server Action on this page) can take up to ~45 s.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Props = PageProps<"/app/jobs/[jobId]/insights">;

export default function InsightsPage(props: Props) {
  return (
    <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">Loading insights…</p>}>
      <Insights params={props.params} />
    </Suspense>
  );
}

type Row = { id: string; candidate_id: string; resume_file_id: string | null; stage_id: string; name: string; score: AppScore };

async function Insights({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  if (!UUID.test(jobId)) notFound();
  const m = await requireMembership();
  const supabase = await createClient();
  const [jobRes, stagesRes, appsRes] = await Promise.all([
    supabase.from("jobs").select("id, title, description, keywords").eq("id", jobId).eq("org_id", m.orgId).maybeSingle(),
    supabase.from("pipeline_stages").select("id, name, kind, position").eq("org_id", m.orgId).order("position"),
    supabase.from("applications").select("id, candidate_id, stage_id, resume_file_id, candidates(full_name)")
      .eq("job_id", jobId).eq("org_id", m.orgId).limit(2000),
  ]);
  for (const r of [jobRes, stagesRes, appsRes]) if (r.error) throw r.error;
  const job = jobRes.data;
  if (!job) notFound(); // also covers jobs a hiring manager is not assigned to

  const keywords = readKeywords(job.keywords);
  const apps = appsRes.data ?? [];
  const scores = await scoreApplications(supabase, apps, keywords);
  const rows: Row[] = apps.map((a) => ({
    id: a.id, candidate_id: a.candidate_id, resume_file_id: a.resume_file_id, stage_id: a.stage_id,
    name: (a.candidates as unknown as { full_name: string } | null)?.full_name ?? "Unknown",
    score: scores.get(a.id)!,
  }));
  const scored = rows.filter((r) => r.score.result).sort((a, b) => b.score.result!.score - a.score.result!.score || a.name.localeCompare(b.name));
  const pending = rows.filter((r) => r.score.state === "pending").length;
  const unreadable = rows.filter((r) => r.score.state === "empty" || r.score.state === "failed").length;
  const values = scored.map((r) => r.score.result!.score);
  const requiredCount = keywords.filter((k) => k.required).length;
  const meetAll = scored.filter((r) => r.score.result!.mustHaves.met === r.score.result!.mustHaves.total).length;
  const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0);

  return (
    <main className="space-y-8">
      <div>
        <Link href={`/app/jobs/${job.id}`} className="text-sm text-zinc-500 dark:text-zinc-400 hover:underline">← Job details</Link>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{job.title}: resume insights</h1>
          <span className="flex gap-4 text-sm font-medium">
            <Link href={`/app/jobs/${job.id}/pipeline`} className="underline">Pipeline</Link>
            <Link href={`/app/candidates?job=${job.id}`} className="underline">List view</Link>
          </span>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
          Scores show how many of this job&apos;s keywords appear in each resume, weighted by importance. They help you sort and
          compare — they are not a decision. Read the resume before moving or rejecting anyone, and don&apos;t use keywords about age,
          race, religion, gender or marital status.
        </p>
      </div>

      <Section title="Keywords">
        <KeywordEditor key={JSON.stringify(keywords)} jobId={job.id} initial={keywords}
          suggestions={isHr(m) ? suggestKeywords(job.description, keywords) : []} canEdit={isHr(m)} />
      </Section>

      {pending > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950">
          <p className="mb-2">{pending} {pending === 1 ? "resume hasn't" : "resumes haven't"} been read yet (received before keyword scanning, or still being read).</p>
          <ReadResumesButton jobId={job.id} count={pending} />
        </div>
      )}

      {keywords.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Add keywords above to score this job&apos;s {apps.length} {apps.length === 1 ? "applicant" : "applicants"}.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Applicants" value={String(apps.length)} />
            <Stat label="Resumes scored" value={String(scored.length)}
              note={unreadable ? `${unreadable} without readable text` : undefined} />
            <Stat label="Average score" value={scored.length ? `${Math.round(values.reduce((s, v) => s + v, 0) / values.length)}%` : "—"} />
            <Stat label="Median score" value={scored.length ? `${median(values)}%` : "—"} />
            <Stat label="Meet all must-haves" value={requiredCount ? `${meetAll} (${pct(meetAll, scored.length)}%)` : "—"}
              note={requiredCount ? undefined : "No must-haves set"} />
          </dl>

          {scored.length > 0 && (
            <div className="grid gap-8 lg:grid-cols-2">
              <Section title="Score distribution">
                <Bars rows={[[0, 19], [20, 39], [40, 59], [60, 79], [80, 100]].map(([lo, hi]) => {
                  const n = values.filter((v) => v >= lo && v <= hi).length;
                  return { label: `${lo}–${hi}%`, value: n, display: `${n} (${pct(n, values.length)}%)`, max: values.length };
                })} />
              </Section>
              <Section title="Keyword coverage" hint="Share of scored resumes that mention each keyword.">
                <Bars rows={keywords.map((k, i) => {
                  const n = scored.filter((r) => r.score.result!.matched.some((h) => h.index === i)).length;
                  return { label: k.term, tag: k.required ? "must-have" : WEIGHT_LABEL[k.weight], value: n, display: `${pct(n, scored.length)}% (${n})`, max: scored.length };
                })} />
              </Section>
              <Section title="Average score by stage" hint="If later stages don't score higher, the keywords may need adjusting.">
                <Bars rows={(stagesRes.data ?? []).flatMap((s) => {
                  const inStage = scored.filter((r) => r.stage_id === s.id).map((r) => r.score.result!.score);
                  if (!inStage.length) return [];
                  const avg = Math.round(inStage.reduce((a, b) => a + b, 0) / inStage.length);
                  return [{ label: s.name, value: avg, display: `${avg}% · ${inStage.length} ${inStage.length === 1 ? "person" : "people"}`, max: 100 }];
                })} />
              </Section>
            </div>
          )}

          {scored.length > 0 && <Ranking rows={scored} keywords={keywords} stages={new Map((stagesRes.data ?? []).map((s) => [s.id, s.name]))} />}
        </>
      )}
    </main>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <dt className="text-sm text-zinc-600 dark:text-zinc-400">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      {note && <dd className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{note}</dd>}
    </div>
  );
}

/** Horizontal bars; the number is always written out, the bar is decoration. */
function Bars({ rows }: { rows: { label: string; tag?: string; value: number; display: string; max: number }[] }) {
  if (!rows.length) return <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing to show yet.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              {r.label}{r.tag && <span className="ml-2 text-xs text-zinc-600 dark:text-zinc-400">{r.tag}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-zinc-700 dark:text-zinc-300">{r.display}</span>
          </div>
          <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className="h-full rounded-full bg-sky-600 dark:bg-sky-500" style={{ width: `${r.max ? Math.max((100 * r.value) / r.max, r.value ? 2 : 0) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ranking({ rows, keywords, stages }: { rows: Row[]; keywords: Keyword[]; stages: Map<string, string> }) {
  const required = keywords.some((k) => k.required);
  return (
    <section aria-labelledby="ranking" className="rounded-lg border border-zinc-200 dark:border-zinc-800">
      <h2 id="ranking" className="px-5 pt-5 font-semibold">Candidates by score</h2>
      <div className="overflow-x-auto">
        <table className="mt-3 w-full text-sm">
          <thead className="border-b border-zinc-200 text-left text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            <tr>
              <th scope="col" className="px-5 py-2 font-medium">#</th>
              <th scope="col" className="px-2 py-2 font-medium">Candidate</th>
              <th scope="col" className="px-2 py-2 font-medium">Score</th>
              {required && <th scope="col" className="px-2 py-2 font-medium">Must-haves</th>}
              <th scope="col" className="px-2 py-2 font-medium">Missing</th>
              <th scope="col" className="px-5 py-2 font-medium">Stage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const res = r.score.result!;
              return (
                <tr key={r.id} className="border-b border-zinc-100 last:border-0 dark:border-zinc-900">
                  <td className="px-5 py-2 tabular-nums text-zinc-600 dark:text-zinc-400">{i + 1}</td>
                  <td className="px-2 py-2">
                    <Link href={`/app/candidates/${r.candidate_id}#application-${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                  </td>
                  <td className="px-2 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${scoreTone(res.score)}`}>{res.score}%</span></td>
                  {required && (
                    <td className="px-2 py-2">
                      {res.mustHaves.met === res.mustHaves.total
                        ? <span className="text-emerald-700 dark:text-emerald-400">All {res.mustHaves.total}</span>
                        : <span className="text-red-700 dark:text-red-400">{res.mustHaves.met} of {res.mustHaves.total}</span>}
                    </td>
                  )}
                  <td className="max-w-xs px-2 py-2 text-zinc-600 dark:text-zinc-400">{res.missing.map((k) => k.term).join(", ") || "None"}</td>
                  <td className="px-5 py-2">{stages.get(r.stage_id) ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
