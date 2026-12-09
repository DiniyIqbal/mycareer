import Link from "next/link";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, ListSkeleton } from "@/components/ui/states";
import { sourceLabel, StageBadge } from "./stage-badge";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/app/candidates">;
type Row = {
  id: string;
  candidate_id: string;
  submitted_at: string;
  source: string;
  stage_id: string;
  candidates: { full_name: string; email: string } | null;
  jobs: { title: string } | null;
  pipeline_stages: { name: string; kind: string } | null;
};

export default function CandidatesPage(props: Props) {
  return (
    <main>
      <h1 className="mb-6 text-[28px] font-medium leading-tight tracking-tight sm:text-3xl">Candidates</h1>
      <Suspense fallback={<ListSkeleton />}>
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

  const m = await requireMembership();
  const supabase = await createClient();

  // Talent pool: candidates with an active (not withdrawn) talent-pool consent. RLS: HR only.
  const { data: poolRows } = await supabase.from("consent_records").select("candidate_id")
    .eq("org_id", m.orgId).eq("purpose", "talent_pool").is("withdrawn_at", null);
  const inPool = new Set((poolRows ?? []).map((r) => r.candidate_id as string));

  let list = supabase
    .from("applications")
    .select(
      "id, candidate_id, submitted_at, source, stage_id, candidates!inner(full_name, email), jobs(title), pipeline_stages(name, kind)",
      { count: "exact" },
    )
    .eq("org_id", m.orgId)
    .order("submitted_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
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
    supabase.from("jobs").select("id, title, status").eq("org_id", m.orgId).neq("status", "draft").order("updated_at", { ascending: false }),
    countsQuery,
  ]);
  for (const r of [rows, stages, jobs, counts]) if (r.error) throw r.error;

  const data = (rows.data ?? []) as unknown as Row[];
  const total = rows.count ?? 0;
  const countByStage = new Map<string, number>();
  for (const a of counts.data ?? []) countByStage.set(a.stage_id, (countByStage.get(a.stage_id) ?? 0) + 1);
  const totalInScope = counts.data?.length ?? 0;

  const href = (next: Record<string, string>) => {
    const sp = new URLSearchParams();
    const merged = { job: jobId, stage: stageId, q, pool: poolOnly ? "1" : "", ...next };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/app/candidates?${s}` : "/app/candidates";
  };
  const filtered = !!(jobId || stageId || q || poolOnly);

  return (
    <>
      <form method="get" action="/app/candidates" className="mb-5 flex flex-wrap items-end gap-3 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <label className="flex min-w-48 flex-1 flex-col text-sm">
          <span className="mb-1.5 font-medium">Search</span>
          <input name="q" type="search" defaultValue={q} placeholder="Name or email"
            className="min-h-11 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted" />
        </label>
        <label className="flex min-w-48 flex-1 flex-col text-sm sm:flex-none">
          <span className="mb-1.5 font-medium">Job</span>
          <select name="job" defaultValue={jobId}
            className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink">
            <option value="">All jobs</option>
            {(jobs.data ?? []).map((j) => (
              <option key={j.id} value={j.id}>{j.title}{j.status !== "published" ? ` (${j.status})` : ""}</option>
            ))}
          </select>
        </label>
        {stageId && <input type="hidden" name="stage" value={stageId} />}
        {isHr(m) && (
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm">
            <input type="checkbox" name="pool" value="1" defaultChecked={poolOnly} className="size-4 accent-accent" />
            Talent pool only
          </label>
        )}
        <button className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong">Filter</button>
        {filtered && (
          <Link href="/app/candidates" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
            Clear filters
          </Link>
        )}
      </form>

      <nav aria-label="Stage" className="mb-5 flex flex-wrap gap-2">
        <StageChip href={href({ stage: "", page: "" })} active={!stageId} label="All" count={totalInScope} />
        {(stages.data ?? []).map((s) => (
          <StageChip key={s.id} href={href({ stage: s.id, page: "" })} active={s.id === stageId}
            label={s.name} count={countByStage.get(s.id) ?? 0} />
        ))}
      </nav>

      {data.length === 0 ? (
        <EmptyState
          title={filtered ? "No candidates match these filters" : "No applications yet"}
          description={filtered ? "Try clearing or adjusting your search, job, or stage filters." : "Applications appear here as soon as someone applies on your careers page."}
          actionHref={filtered ? "/app/candidates" : undefined}
          actionLabel={filtered ? "Clear filters" : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Candidate applications</caption>
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Candidate</th>
                <th scope="col" className="px-4 py-3 font-medium">Job</th>
                <th scope="col" className="px-4 py-3 font-medium">Stage</th>
                <th scope="col" className="px-4 py-3 font-medium">Applied</th>
                <th scope="col" className="hidden px-5 py-3 font-medium sm:table-cell">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((a) => (
                <tr key={a.id} className="min-h-12 transition-colors hover:bg-surface-muted/50">
                  <td className="px-5 py-3.5">
                    <Link href={`/app/candidates/${a.candidate_id}#application-${a.id}`} className="font-medium text-ink hover:text-accent-strong hover:underline dark:hover:text-accent">
                      {a.candidates?.full_name}
                    </Link>
                    {inPool.has(a.candidate_id) && (
                      <span className="ml-2 inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                        Talent pool
                      </span>
                    )}
                    <p className="mt-0.5 text-xs text-ink-muted">{a.candidates?.email}</p>
                  </td>
                  <td className="px-4 py-3.5">{a.jobs?.title}</td>
                  <td className="px-4 py-3.5">
                    {a.pipeline_stages && <StageBadge name={a.pipeline_stages.name} kind={a.pipeline_stages.kind} />}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-ink-muted">{formatDate(a.submitted_at, m.orgTimezone)}</td>
                  <td className="hidden px-5 py-3.5 text-ink-muted sm:table-cell">{sourceLabel(a.source)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE && (
        <nav aria-label="Pages" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="tabular-nums text-ink-muted">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </span>
          <span className="flex gap-2">
            {page > 1 && (
              <Link href={href({ page: String(page - 1) })} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-medium transition-colors hover:bg-surface-muted">
                Previous
              </Link>
            )}
            {page * PAGE_SIZE < total && (
              <Link href={href({ page: String(page + 1) })} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-medium transition-colors hover:bg-surface-muted">
                Next
              </Link>
            )}
          </span>
        </nav>
      )}
    </>
  );
}

function StageChip({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link href={href} aria-current={active ? "true" : undefined}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-muted aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-ink-inverse">
      {label} <span className="tabular-nums opacity-75">{count}</span>
    </Link>
  );
}
