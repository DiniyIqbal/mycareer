"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { readPendingResumes } from "@/lib/resume/extract";
import { highlight, keywordsSchema, type Keyword, type MatchResult, type Segment } from "@/lib/resume/keywords";
import { requirementsSchema, type Requirements, type Scorecard } from "@/lib/resume/requirements";
import { readCriteria, scoreText } from "@/lib/resume/scores";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

/** HR sets what to look for in resumes for this job. Scores recalculate from stored text. */
export async function saveKeywords(raw: { jobId: string; keywords: Keyword[] }): Promise<ActionResult> {
  const m = await requireMembership();
  if (!isHr(m)) return { ok: false, error: "Only recruiters and admins can change keywords." };
  const jobId = z.uuid().safeParse(raw.jobId);
  if (!jobId.success) return { ok: false, error: "Invalid request." };
  const parsed = keywordsSchema.safeParse(raw.keywords);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the keywords." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("jobs").update({ keywords: parsed.data })
    .eq("id", jobId.data).eq("org_id", m.orgId).select("id");
  if (error || !data?.length) {
    if (error) console.error("[keywords] save failed:", error);
    return { ok: false, error: "Could not save the keywords. Please try again." };
  }
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "job.keywords", entity: "job", entityId: jobId.data,
    metadata: { count: parsed.data.length } });
  refresh();
  return { ok: true, message: parsed.data.length ? "Keywords saved. Scores are updated." : "Keywords cleared." };
}

/** HR sets the job's structured requirements (experience, education, languages). */
export async function saveRequirements(raw: { jobId: string; requirements: Requirements }): Promise<ActionResult> {
  const m = await requireMembership();
  if (!isHr(m)) return { ok: false, error: "Only recruiters and admins can change requirements." };
  const jobId = z.uuid().safeParse(raw.jobId);
  if (!jobId.success) return { ok: false, error: "Invalid request." };
  const parsed = requirementsSchema.safeParse(raw.requirements);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the requirements." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("jobs").update({ requirements: parsed.data })
    .eq("id", jobId.data).eq("org_id", m.orgId).select("id");
  if (error || !data?.length) {
    if (error) console.error("[requirements] save failed:", error);
    return { ok: false, error: "Could not save the requirements. Please try again." };
  }
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "job.requirements", entity: "job", entityId: jobId.data,
    metadata: { set: Object.keys(parsed.data) } });
  refresh();
  return { ok: true, message: "Requirements saved. Scores are updated." };
}

/**
 * Reads the text of this job's resumes that have not been read yet (e.g.
 * received before keyword scanning existed). The job is fetched with the
 * user's own client first, so only people who can see the job can start it.
 */
export async function readJobResumes(raw: { jobId: string }): Promise<ActionResult> {
  const m = await requireMembership();
  const jobId = z.uuid().safeParse(raw.jobId);
  if (!jobId.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data: apps, error } = await supabase.from("applications").select("resume_file_id")
    .eq("job_id", jobId.data).eq("org_id", m.orgId).not("resume_file_id", "is", null).limit(2000);
  if (error) return { ok: false, error: "Could not load the applications." };
  const ids = [...new Set((apps ?? []).map((a) => a.resume_file_id as string))];
  const { read, left } = await readPendingResumes(createAdminClient(), m.orgId, ids);
  refresh();
  return { ok: true, message: left > 0 ? `Read ${read} resumes; ${left} still to go. Run it again to continue.` : `Read ${read} ${read === 1 ? "resume" : "resumes"}.` };
}

export type HighlightResult =
  | { ok: true; state: "done"; segments: Segment[]; keywords: Keyword[]; result: MatchResult | null; card: Scorecard | null }
  | { ok: true; state: "pending" | "empty" | "failed" | "none" }
  | { ok: false; error: string };

/**
 * The resume text of one application with this job's keywords marked.
 * Showing resume content is audited like opening the file (PRD §13).
 */
export async function resumeHighlights(raw: { applicationId: string }): Promise<HighlightResult> {
  const m = await requireMembership();
  const appId = z.uuid().safeParse(raw.applicationId);
  if (!appId.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  // RLS: hiring managers reach only applications on jobs assigned to them.
  const { data: app } = await supabase.from("applications").select("id, candidate_id, resume_file_id, jobs(keywords, requirements)")
    .eq("id", appId.data).eq("org_id", m.orgId).maybeSingle();
  if (!app) return { ok: false, error: "This application is not available." };
  if (!app.resume_file_id) return { ok: true, state: "none" };
  const { data: text } = await supabase.from("resume_texts").select("status, body").eq("file_id", app.resume_file_id).maybeSingle();
  if (!text) return { ok: true, state: "pending" };
  if (text.status !== "done") return { ok: true, state: text.status as "empty" | "failed" };

  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "resume.text_view", entity: "candidate_file",
    entityId: app.resume_file_id, metadata: { candidate_id: app.candidate_id, application_id: app.id } });
  const criteria = readCriteria((app.jobs as unknown as { keywords: unknown; requirements: unknown } | null) ?? {});
  const { result, card } = scoreText(text.body, criteria, new Date());
  return { ok: true, state: "done", segments: highlight(text.body, criteria.keywords), keywords: criteria.keywords, result, card };
}
