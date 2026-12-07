import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchResume, readKeywords, type Keyword, type MatchResult } from "./keywords";
import { buildScorecard, hasRequirements, readRequirements, type Requirements, type Scorecard } from "./requirements";

import type { ResumeState } from "./overview";
export type { ResumeState };
export type AppScore = { state: ResumeState; result: MatchResult | null; card: Scorecard | null };

/** What a job is scored on: its keywords and structured requirements. */
export type JobCriteria = { keywords: Keyword[]; requirements: Requirements };
export const readCriteria = (job: { keywords?: unknown; requirements?: unknown }): JobCriteria =>
  ({ keywords: readKeywords(job.keywords), requirements: readRequirements(job.requirements) });
export const hasCriteria = (c: JobCriteria) => c.keywords.length > 0 || hasRequirements(c.requirements);

/** Scorecard for one resume text against a job's criteria (null if the job has none). */
export function scoreText(body: string, c: JobCriteria, now: Date): { result: MatchResult | null; card: Scorecard | null } {
  if (!hasCriteria(c)) return { result: null, card: null };
  const result = c.keywords.length ? matchResume(body, c.keywords) : null;
  return { result, card: buildScorecard(body, c.requirements, result, c.keywords.length, now) };
}

/**
 * Scores for a job's applications, computed at request time from the stored
 * resume text, so changing keywords or requirements updates every score at
 * once. Uses the caller's (RLS) client: people see scores only for resumes
 * they may open.
 */
export async function scoreApplications(
  supabase: SupabaseClient,
  apps: { id: string; resume_file_id: string | null }[],
  criteria: JobCriteria,
  now: Date,
): Promise<Map<string, AppScore>> {
  return scoreAcrossJobs(supabase, apps, () => criteria, now);
}

/** Like scoreApplications, for applications to several jobs: each is scored on its own job's criteria (none → no card). */
export async function scoreAcrossJobs<A extends { id: string; resume_file_id: string | null }>(
  supabase: SupabaseClient,
  apps: A[],
  criteriaFor: (app: A) => JobCriteria | undefined,
  now: Date,
): Promise<Map<string, AppScore>> {
  const out = new Map<string, AppScore>();
  const scored = apps.map((a) => ({ a, criteria: criteriaFor(a) }));
  // Only resumes of applications that have criteria to score against are read.
  const fileIds = [...new Set(scored.filter((x) => x.criteria).map((x) => x.a.resume_file_id).filter((x): x is string => !!x))];
  const texts = new Map<string, { status: ResumeState; body: string }>();
  // Chunked so the request URL stays short.
  for (let i = 0; i < fileIds.length; i += 150) {
    const { data, error } = await supabase.from("resume_texts").select("file_id, status, body").in("file_id", fileIds.slice(i, i + 150));
    if (error) throw error;
    for (const t of data ?? []) texts.set(t.file_id, { status: t.status as ResumeState, body: t.body });
  }
  for (const { a, criteria } of scored) {
    const t = a.resume_file_id ? texts.get(a.resume_file_id) : undefined;
    const state: ResumeState = !a.resume_file_id ? "none" : (t?.status ?? "pending");
    out.set(a.id, { state, ...(state === "done" && criteria ? scoreText(t!.body, criteria, now) : { result: null, card: null }) });
  }
  return out;
}
