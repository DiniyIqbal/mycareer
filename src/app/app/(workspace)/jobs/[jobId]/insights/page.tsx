import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { median, scoreTone, suggestKeywords, WEIGHT_LABEL } from "@/lib/resume/keywords";
import { EDU_LABEL, EDU_LEVELS, STATUS_LABEL, type PartStatus, type ScorePart } from "@/lib/resume/requirements";
import { hasCriteria, readCriteria, scoreApplications, type AppScore } from "@/lib/resume/scores";
import { createClient } from "@/lib/supabase/server";
import { KeywordEditor } from "./keyword-editor";
import { ReadResumesButton } from "./read-button";
import { RequirementsEditor } from "./requirements-editor";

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

type Row = { id: string; candidate_id: string; stage_id: string; name: string; score: AppScore };

async function Insights({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  if (!UUID.test(jobId)) notFound();
  await connection(); // "now" (for "Present" in CVs) is request time
  const m = await requireMembership();
  const supabase = await createClient();
  const [jobRes, stagesRes, appsRes] = await Promise.all([
    supabase.from("jobs").select("id, title, description, keywords, requirements").eq("id", jobId).eq("org_id", m.orgId).maybeSingle(),
    supabase.from("pipeline_stages").select("id, name, kind, position").eq("org_id", m.orgId).order("position"),
    supabase.from("applications").select("id, candidate_id, stage_id, resume_file_id, candidates(full_name)")
      .eq("job_id", jobId).eq("org_id", m.orgId).limit(2000),
  ]);
  for (const r of [jobRes, stagesRes, appsRes]) if (r.error) throw r.error;
  const job = jobRes.data;
  if (!job) notFound(); // also covers jobs a hiring manager is not assigned to

  const criteria = readCriteria(job);
  const { keywords, requirements } = criteria;
  const apps = appsRes.data ?? [];
  const scores = await scoreApplications(supabase, apps, criteria, new Date());
  const rows: Row[] = apps.map((a) => ({
    id: a.id, candidate_id: a.candidate_id, stage_id: a.stage_id,
    name: (a.candidates as unknown as { full_name: string } | null)?.full_name ?? "Unknown",
    score: scores.get(a.id)!,
  }));
  const scored = rows.filter((r) => r.score.card)
    .sort((a, b) => b.score.card!.overall - a.score.card!.overall || a.name.localeCompare(b.name));
  const pending = rows.filter((r) => r.score.state === "pending").length;
  const unreadable = rows.filter((r) => r.score.state === "empty" || r.score.state === "failed").length;
  const values = scored.map((r) => r.score.card!.overall);
  const hasMustHaves = keywords.some((k) => k.required) || !!(requirements.experience?.required || requirements.education?.required || requirements.languages?.required);
  const meetAll = scored.filter((r) => r.score.card!.missingMustHaves.length === 0).length;
  const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0);
  const part = (r: Row, key: ScorePart["key"]) => r.score.card!.parts.find((p) => p.key === key);
  const canEdit = isHr(m);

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
          Each CV is scored against this job&apos;s requirements and keywords. Scores help you sort and compare — they are not
          a decision. Read the CV before moving or rejecting anyone, and don&apos;t use criteria about age, race, religion,
          gender or marital status.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Requirements" hint="Experience 25% · education 20% · languages 15% of the overall score (rescaled to what you set).">
          <RequirementsEditor key={JSON.stringify(requirements)} jobId={job.id} initial={requirements} canEdit={canEdit} />
        </Section>
        <Section title="Skills (keywords)" hint="40% of the overall score.">
          <KeywordEditor key={JSON.stringify(keywords)} jobId={job.id} initial={keywords}
            suggestions={canEdit ? suggestKeywords(job.description, keywords) : []} canEdit={canEdit} />
        </Section>
      </div>

      {pending > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950">
          <p className="mb-2">{pending} {pending === 1 ? "CV hasn't" : "CVs haven't"} been read yet (received before scanning, or still being read).</p>
          <ReadResumesButton jobId={job.id} count={pending} />
        </div>
      )}

      {!hasCriteria(criteria) ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Set requirements or keywords above to score this job&apos;s {apps.length} {apps.length === 1 ? "applicant" : "applicants"}.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Applicants" value={String(apps.length)} />
            <Stat label="CVs scored" value={String(scored.length)} note={unreadable ? `${unreadable} without readable text` : undefined} />
            <Stat label="Average match" value={scored.length ? `${Math.round(values.reduce((s, v) => s + v, 0) / values.length)}%` : "—"} />
            <Stat label="Median match" value={scored.length ? `${median(values)}%` : "—"} />
            <Stat label="Meet all must-haves" value={hasMustHaves ? `${meetAll} (${pct(meetAll, scored.length)}%)` : "—"}
              note={hasMustHaves ? undefined : "No must-haves set"} />
          </dl>

          {scored.length > 0 && (
            <div className="grid gap-8 lg:grid-cols-2">
              <Section title="Overall match">
                <Bars rows={[[0, 19], [20, 39], [40, 59], [60, 79], [80, 100]].map(([lo, hi]) => {
                  const n = values.filter((v) => v >= lo && v <= hi).length;
                  return { label: `${lo}–${hi}%`, value: n, display: `${n} (${pct(n, values.length)}%)`, max: values.length };
                })} />
              </Section>

              {(requirements.experience || requirements.education || requirements.languages) && (
                <Section title="Requirements met" hint="Share of scored CVs per requirement.">
                  <StatusBars rows={(["experience", "education", "languages"] as const).flatMap((key) => {
                    const parts = scored.map((r) => part(r, key)).filter((p): p is ScorePart => !!p);
                    return parts.length ? [{ label: parts[0].label, needed: parts[0].needed, parts }] : [];
                  })} total={scored.length} />
                </Section>
              )}

              {requirements.experience && (
                <Section title="Years of experience" hint="From work-history dates in each CV.">
                  <Bars rows={[[0, 1, "Under 1 year"], [1, 3, "1–3 years"], [3, 5, "3–5 years"], [5, 10, "5–10 years"], [10, 99, "10+ years"]].map(([lo, hi, label]) => {
                    const n = scored.filter((r) => { const y = r.score.card!.experienceYears; return y !== null && y >= (lo as number) && y < (hi as number); }).length;
                    return { label: label as string, value: n, display: `${n} (${pct(n, scored.length)}%)`, max: scored.length };
                  }).concat([{ label: "No dates found", value: scored.filter((r) => r.score.card!.experienceYears === null).length,
                    display: String(scored.filter((r) => r.score.card!.experienceYears === null).length), max: scored.length }])} />
                </Section>
              )}

              {requirements.education && (
                <Section title="Highest education" hint="Highest qualification named in each CV.">
                  <Bars rows={[...EDU_LEVELS].reverse().map((lvl) => {
                    const n = scored.filter((r) => r.score.card!.education === lvl).length;
                    return { label: EDU_LABEL[lvl], value: n, display: `${n} (${pct(n, scored.length)}%)`, max: scored.length };
                  }).concat([{ label: "Not found", value: scored.filter((r) => !r.score.card!.education).length,
                    display: String(scored.filter((r) => !r.score.card!.education).length), max: scored.length }])} />
                </Section>
              )}

              {keywords.length > 0 && (
                <Section title="Keyword coverage" hint="Share of scored CVs that mention each keyword.">
                  <Bars rows={keywords.map((k, i) => {
                    const n = scored.filter((r) => r.score.result?.matched.some((h) => h.index === i)).length;
                    return { label: k.term, tag: k.required ? "must-have" : WEIGHT_LABEL[k.weight], value: n, display: `${pct(n, scored.length)}% (${n})`, max: scored.length };
                  })} />
                </Section>
              )}

              <Section title="Average match by stage" hint="If later stages don't score higher, the requirements may need adjusting.">
                <Bars rows={(stagesRes.data ?? []).flatMap((s) => {
                  const inStage = scored.filter((r) => r.stage_id === s.id).map((r) => r.score.card!.overall);
                  if (!inStage.length) return [];
                  const avg = Math.round(inStage.reduce((a, b) => a + b, 0) / inStage.length);
                  return [{ label: s.name, value: avg, display: `${avg}% · ${inStage.length} ${inStage.length === 1 ? "person" : "people"}`, max: 100 }];
                })} />
              </Section>
            </div>
          )}

          {scored.length > 0 && (
            <Ranking rows={scored} stages={new Map((stagesRes.data ?? []).map((s) => [s.id, s.name]))} hasMustHaves={hasMustHaves}
              columns={{ skills: keywords.length > 0, experience: !!requirements.experience, education: !!requirements.education, languages: !!requirements.languages }} />
          )}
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

const STATUS_BAR: Record<PartStatus, string> = {
  met: "bg-emerald-600 dark:bg-emerald-500", partly: "bg-amber-500 dark:bg-amber-400",
  missing: "bg-red-600 dark:bg-red-500", unknown: "bg-zinc-400 dark:bg-zinc-500",
};

/** One stacked bar per requirement (met / partly / not met / not found), with the counts written out. */
function StatusBars({ rows, total }: { rows: { label: string; needed: string; parts: ScorePart[] }[]; total: number }) {
  return (
    <ul className="space-y-4">
      {rows.map((r) => {
        const counts = (["met", "partly", "missing", "unknown"] as const).map((s) => [s, r.parts.filter((p) => p.status === s).length] as const);
        return (
          <li key={r.label}>
            <p className="text-sm"><span className="font-medium">{r.label}</span> <span className="text-zinc-600 dark:text-zinc-400">· {r.needed}</span></p>
            <div aria-hidden className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              {counts.map(([s, n]) => n > 0 && <div key={s} className={STATUS_BAR[s]} style={{ width: `${(100 * n) / total}%` }} />)}
            </div>
            <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-zinc-700 dark:text-zinc-300">
              {counts.filter(([, n]) => n > 0).map(([s, n]) => (
                <span key={s} className="flex items-center gap-1"><span aria-hidden className={`inline-block size-2 rounded-full ${STATUS_BAR[s]}`} />{STATUS_LABEL[s]}: {n}</span>
              ))}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const STATUS_TEXT: Record<PartStatus, string> = {
  met: "text-emerald-700 dark:text-emerald-400", partly: "text-amber-700 dark:text-amber-400",
  missing: "text-red-700 dark:text-red-400", unknown: "text-zinc-600 dark:text-zinc-400",
};

function Ranking({ rows, stages, hasMustHaves, columns }: {
  rows: Row[]; stages: Map<string, string>; hasMustHaves: boolean;
  columns: { skills: boolean; experience: boolean; education: boolean; languages: boolean };
}) {
  const cell = (p: ScorePart | undefined) => p ? <span className={STATUS_TEXT[p.status]}>{p.found}</span> : "—";
  return (
    <section aria-labelledby="ranking" className="rounded-lg border border-zinc-200 dark:border-zinc-800">
      <h2 id="ranking" className="px-5 pt-5 font-semibold">Candidates by match</h2>
      <div className="overflow-x-auto">
        <table className="mt-3 w-full text-sm">
          <thead className="border-b border-zinc-200 text-left text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            <tr>
              <th scope="col" className="px-5 py-2 font-medium">#</th>
              <th scope="col" className="px-2 py-2 font-medium">Candidate</th>
              <th scope="col" className="px-2 py-2 font-medium">Match</th>
              {columns.experience && <th scope="col" className="px-2 py-2 font-medium">Experience</th>}
              {columns.education && <th scope="col" className="px-2 py-2 font-medium">Education</th>}
              {columns.languages && <th scope="col" className="px-2 py-2 font-medium">Languages</th>}
              {columns.skills && <th scope="col" className="px-2 py-2 font-medium">Keywords</th>}
              {hasMustHaves && <th scope="col" className="px-2 py-2 font-medium">Missing must-haves</th>}
              <th scope="col" className="px-5 py-2 font-medium">Stage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const card = r.score.card!;
              const p = (k: ScorePart["key"]) => card.parts.find((x) => x.key === k);
              return (
                <tr key={r.id} className="border-b border-zinc-100 last:border-0 dark:border-zinc-900">
                  <td className="px-5 py-2 tabular-nums text-zinc-600 dark:text-zinc-400">{i + 1}</td>
                  <td className="px-2 py-2">
                    <Link href={`/app/candidates/${r.candidate_id}#application-${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                  </td>
                  <td className="px-2 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${scoreTone(card.overall)}`}>{card.overall}%</span></td>
                  {columns.experience && <td className="px-2 py-2">{cell(p("experience"))}</td>}
                  {columns.education && <td className="px-2 py-2">{cell(p("education"))}</td>}
                  {columns.languages && <td className="px-2 py-2">{cell(p("languages"))}</td>}
                  {columns.skills && <td className="px-2 py-2">{cell(p("skills"))}</td>}
                  {hasMustHaves && (
                    <td className="max-w-xs px-2 py-2">
                      {card.missingMustHaves.length ? <span className="text-red-700 dark:text-red-400">{card.missingMustHaves.join(", ")}</span> : <span className="text-emerald-700 dark:text-emerald-400">None</span>}
                    </td>
                  )}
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
