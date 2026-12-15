"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { zonedTimeToIso } from "@/lib/dates";
import { deliverDueForApplication } from "@/lib/messages/deliver";
import { createClient } from "@/lib/supabase/server";

const PRE_INTERVIEW_STAGES = new Set(["new", "under_review", "assessment", "shortlisted"]);

export type InterviewResult = { ok: true } | { ok: false; error: string };

const scheduleInput = z.object({
  applicationId: z.uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time"),
  minutes: z.number().int().min(15, "Interviews are at least 15 minutes").max(480, "Interviews are at most 8 hours"),
  mode: z.enum(["in_person", "video", "phone"]),
  location: z.string().trim().max(300, "Keep the location under 300 characters").optional(),
  interviewerId: z.uuid().optional(),
});

/** HR schedules an interview. Times are entered in the organisation's time zone. */
export async function scheduleInterview(input: z.input<typeof scheduleInput>): Promise<InterviewResult> {
  const m = await requireMembership();
  if (!isHr(m)) return { ok: false, error: "Only recruiters and admins can schedule interviews." };
  const parsed = scheduleInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the interview details." };
  const v = parsed.data;

  const [h, min] = v.time.split(":").map(Number);
  const start = zonedTimeToIso(v.date, h, min, 0, m.orgTimezone);
  if (Number.isNaN(Date.parse(start))) return { ok: false, error: "That date or time is not valid." };
  if (Date.parse(start) < Date.now()) return { ok: false, error: "Choose a time in the future." };
  const end = new Date(Date.parse(start) + v.minutes * 60_000).toISOString();

  const supabase = await createClient();
  // RLS: only returns applications in this organisation.
  const { data: app, error: appError } = await supabase
    .from("applications")
    .select("id, stage_id, pipeline_stages(kind)")
    .eq("id", v.applicationId)
    .eq("org_id", m.orgId)
    .maybeSingle();
  if (appError) throw appError;
  if (!app) return { ok: false, error: "This application is no longer available." };

  const { data, error } = await supabase
    .from("interviews")
    .insert({
      org_id: m.orgId, application_id: v.applicationId, interviewer_id: v.interviewerId ?? null,
      scheduled_at: start, ends_at: end, mode: v.mode, location: v.location || null, created_by: m.userId,
    })
    .select("id").single();
  if (error) {
    console.error("[interviews] insert failed:", error);
    return { ok: false, error: "The interview could not be saved. Check the details and try again." };
  }

  // Keep pipeline stage in sync: if the candidate is still in an earlier stage,
  // advance them to the Interview stage so they appear under Candidates → Interview.
  const currentKind = (app.pipeline_stages as unknown as { kind: string } | null)?.kind ?? "";
  if (PRE_INTERVIEW_STAGES.has(currentKind)) {
    const { data: interviewStage } = await supabase
      .from("pipeline_stages")
      .select("id")
      .eq("org_id", m.orgId)
      .eq("kind", "interview")
      .order("position", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (interviewStage && interviewStage.id !== app.stage_id) {
      const { error: moveError } = await supabase
        .from("applications")
        .update({ stage_id: interviewStage.id })
        .eq("id", v.applicationId)
        .eq("org_id", m.orgId)
        .eq("stage_id", app.stage_id);
      if (moveError) {
        console.error("[interviews] stage advance failed:", moveError);
      } else {
        after(async () => {
          try {
            await deliverDueForApplication(v.applicationId);
          } catch (e) {
            console.error("[interviews] stage email failed:", e);
          }
        });
      }
    }
  }

  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "interview.scheduled", entity: "interview", entityId: data.id });
  refresh();
  return { ok: true };
}

const statusInput = z.object({
  interviewId: z.uuid(),
  status: z.enum(["completed", "no_show", "cancelled"]),
});

/** Update a scheduled interview to completed, no_show, or cancelled. */
export async function updateInterviewStatus(input: z.input<typeof statusInput>): Promise<InterviewResult> {
  const m = await requireMembership();
  if (!isHr(m)) return { ok: false, error: "Only recruiters and admins can update interviews." };
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid interview update." };
  const { interviewId, status } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("interviews").update({ status })
    .eq("id", interviewId).eq("org_id", m.orgId).eq("status", "scheduled").select("id");
  if (error || !data?.length) return { ok: false, error: "The interview could not be updated. Refresh and try again." };
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: `interview.${status}`, entity: "interview", entityId: interviewId });
  refresh();
  return { ok: true };
}

/** Cancel a scheduled interview (kept on record with status "cancelled"). */
export async function cancelInterview(input: { interviewId: string }): Promise<InterviewResult> {
  return updateInterviewStatus({ interviewId: input.interviewId, status: "cancelled" });
}
