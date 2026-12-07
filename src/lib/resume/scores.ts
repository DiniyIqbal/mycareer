import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchResume, readKeywords, type Keyword, type MatchResult } from "./keywords";

export type ResumeState = "none" | "pending" | "done" | "empty" | "failed";
export type AppScore = { state: ResumeState; result: MatchResult | null };

/**
 * Keyword scores for a job's applications, computed at request time from the
 * stored resume text, so changing a keyword updates every score at once.
 * Uses the caller's (RLS) client: people see scores only for resumes they may
 * open. Returns an empty map when the job has no keywords.
 */
export async function scoreApplications(
  supabase: SupabaseClient,
  apps: { id: string; resume_file_id: string | null }[],
  keywords: Keyword[],
): Promise<Map<string, AppScore>> {
  const out = new Map<string, AppScore>();
  const fileIds = [...new Set(apps.map((a) => a.resume_file_id).filter((x): x is string => !!x))];
  const texts = new Map<string, { status: ResumeState; body: string }>();
  // Chunked so the request URL stays short.
  for (let i = 0; i < fileIds.length; i += 150) {
    const { data, error } = await supabase.from("resume_texts").select("file_id, status, body").in("file_id", fileIds.slice(i, i + 150));
    if (error) throw error;
    for (const t of data ?? []) texts.set(t.file_id, { status: t.status as ResumeState, body: t.body });
  }
  for (const a of apps) {
    const t = a.resume_file_id ? texts.get(a.resume_file_id) : undefined;
    const state: ResumeState = !a.resume_file_id ? "none" : (t?.status ?? "pending");
    out.set(a.id, { state, result: state === "done" && keywords.length ? matchResume(t!.body, keywords) : null });
  }
  return out;
}

export { readKeywords };
