"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import { deliverDueForApplication } from "@/lib/messages/deliver";
import { createClient } from "@/lib/supabase/server";

export type PsyResult = { ok: true; message: string } | { ok: false; error: string };

const NOT_HR: PsyResult = { ok: false, error: "Only recruiters and admins can manage questionnaires." };

/** Emails queued by the database functions go out straight after the response. */
function sendQueued(applicationId: string) {
  after(async () => {
    try {
      await deliverDueForApplication(applicationId);
    } catch (e) {
      console.error("[psychometrics] sending email failed:", e);
    }
  });
}

/** Which questionnaire a job sends at the Assessment stage (null = none, and no gate before Interview). */
export async function setJobQuestionnaire(input: { jobId: string; testId: string | null }): Promise<PsyResult> {
  const m = await requireMembership();
  if (!isHr(m)) return NOT_HR;
  const jobId = z.uuid().safeParse(input.jobId);
  const testId = z.uuid().nullable().safeParse(input.testId);
  if (!jobId.success || !testId.success) return { ok: false, error: "Choose a questionnaire from the list." };

  const supabase = await createClient();
  if (testId.data) {
    const { data: test } = await supabase.from("psychometric_tests").select("id, questions, archived_at")
      .eq("id", testId.data).eq("org_id", m.orgId).maybeSingle();
    if (!test || test.archived_at) return { ok: false, error: "That questionnaire is archived or was deleted. Choose another." };
    if (!Array.isArray(test.questions) || test.questions.length === 0) return { ok: false, error: "That questionnaire has no statements yet. Add some first." };
  }
  const { data, error } = await supabase.from("jobs").update({ psychometric_test_id: testId.data })
    .eq("id", jobId.data).eq("org_id", m.orgId).select("id");
  if (error || !data?.length) {
    if (error) console.error("[psychometrics] job update failed:", error);
    return { ok: false, error: "The job could not be updated. Please try again." };
  }
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "job.psychometric_test", entity: "job", entityId: jobId.data,
    metadata: { test_id: testId.data } });
  refresh();
  return {
    ok: true,
    message: testId.data
      ? "Saved. Candidates moved to Assessment get this questionnaire, and need to finish it before Interview."
      : "Saved. This job sends no questionnaire, and candidates can go straight to Interview.",
  };
}

/** Send the job's questionnaire (or a chosen one) now. */
export async function sendQuestionnaire(input: { applicationId: string; testId?: string }): Promise<PsyResult> {
  const m = await requireMembership();
  if (!isHr(m)) return NOT_HR;
  const app = z.uuid().safeParse(input.applicationId);
  const test = z.uuid().optional().safeParse(input.testId || undefined);
  if (!app.success || !test.success) return { ok: false, error: "Choose a questionnaire to send." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("send_psychometric", { p_application: app.data, ...(test.data ? { p_test: test.data } : {}) });
  if (error) {
    if (error.code === "MC409") return { ok: false, error: "A questionnaire is already open or submitted for this application, or the chosen one has no statements." };
    if (error.code === "P0001") return { ok: false, error: "This job has no questionnaire. Choose one to send." };
    console.error("[psychometrics] send failed:", error);
    return { ok: false, error: "The questionnaire could not be sent. Please try again." };
  }
  sendQueued(app.data);
  refresh();
  return { ok: true, message: "Questionnaire sent. The candidate gets an email with a link to answer it." };
}

const extendInput = z.object({
  assignmentId: z.uuid(),
  applicationId: z.uuid(),
  days: z.number().int().min(1, "Choose at least 1 day").max(30, "Choose at most 30 days"),
  remind: z.boolean(),
});

/** More time for an open questionnaire, optionally with a reminder email. */
export async function extendQuestionnaire(input: z.input<typeof extendInput>): Promise<PsyResult> {
  const m = await requireMembership();
  if (!isHr(m)) return NOT_HR;
  const parsed = extendInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the number of days." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("extend_psychometric", {
    p_assignment: parsed.data.assignmentId, p_days: parsed.data.days, p_remind: parsed.data.remind,
  });
  if (error) {
    if (error.code === "MC409") return { ok: false, error: "Only a questionnaire that is still open can be extended." };
    console.error("[psychometrics] extend failed:", error);
    return { ok: false, error: "The due date could not be changed. Please try again." };
  }
  if (parsed.data.remind) sendQueued(parsed.data.applicationId);
  refresh();
  const due = formatDate(String(data), m.orgTimezone);
  return { ok: true, message: parsed.data.remind ? `Now due ${due}. A reminder email is on its way.` : `Now due ${due}.` };
}

const waiveInput = z.object({
  applicationId: z.uuid(),
  reason: z.string().trim().min(3, "Say briefly why the questionnaire is being skipped").max(500, "Keep the reason under 500 characters"),
});

/** Skip the questionnaire for one candidate, with a reason (audited). */
export async function waiveQuestionnaire(input: z.input<typeof waiveInput>): Promise<PsyResult> {
  const m = await requireMembership();
  if (!isHr(m)) return NOT_HR;
  const parsed = waiveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Add a reason." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("waive_psychometric", { p_application: parsed.data.applicationId, p_reason: parsed.data.reason });
  if (error) {
    if (error.code === "MC409") return { ok: false, error: "The candidate has already submitted the questionnaire, so it can't be skipped." };
    console.error("[psychometrics] waive failed:", error);
    return { ok: false, error: "The questionnaire could not be skipped. Please try again." };
  }
  refresh();
  return { ok: true, message: "Questionnaire skipped. The reason is saved in the audit log." };
}
