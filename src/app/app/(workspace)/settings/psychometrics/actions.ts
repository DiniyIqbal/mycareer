"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { MAX_QUESTIONS } from "@/lib/psychometrics/score";
import { createClient } from "@/lib/supabase/server";

export type TestResult = { ok: true; message: string; id?: string } | { ok: false; error: string; field?: string };

const optional = (max: number, msg: string) =>
  z.string().trim().max(max, msg).transform((s) => s || null).nullable().optional();

const questionInput = z.object({
  id: z.string().max(64).optional(),
  text_en: z.string().trim().min(1, "Every statement needs English text").max(300, "Keep each statement under 300 characters"),
  text_ms: optional(300, "Keep each Malay statement under 300 characters"),
  trait: z.string().trim().min(1, "Give every statement a trait, e.g. Teamwork").max(60, "Keep trait names under 60 characters"),
  reverse: z.boolean(),
});

const testInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Give the questionnaire a name").max(120, "Keep the name under 120 characters"),
  name_ms: optional(120, "Keep the Malay name under 120 characters"),
  intro_en: z.string().trim().max(2000, "Keep the introduction under 2,000 characters"),
  intro_ms: optional(2000, "Keep the Malay introduction under 2,000 characters"),
  due_days: z.number().int("Days must be a whole number").min(1, "Allow at least 1 day").max(30, "Allow at most 30 days"),
  questions: z.array(questionInput).min(1, "Add at least one statement").max(MAX_QUESTIONS, `A questionnaire can have up to ${MAX_QUESTIONS} statements`),
});

async function requireHr() {
  const m = await requireMembership();
  return isHr(m) ? m : null;
}

/** Create or update a questionnaire. Candidates who already have it keep the version they were sent. */
export async function saveTest(input: z.input<typeof testInput>): Promise<TestResult> {
  const m = await requireHr();
  if (!m) return { ok: false, error: "Only recruiters and admins can edit questionnaires." };
  const parsed = testInput.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.message ?? "Check the questionnaire and try again.", field: issue?.path.join(".") };
  }
  const { id, questions, ...fields } = parsed.data;
  // Stable ids: answers are stored by question id.
  const values = { ...fields, questions: questions.map((q) => ({ ...q, id: q.id || randomUUID(), text_ms: q.text_ms ?? null })) };

  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("psychometric_tests").update(values).eq("id", id).eq("org_id", m.orgId).select("id").maybeSingle()
    : await supabase.from("psychometric_tests").insert({ ...values, org_id: m.orgId, created_by: m.userId }).select("id").single();
  if (error) {
    console.error("[psychometrics] save failed:", error);
    return { ok: false, error: "The questionnaire could not be saved. Please try again." };
  }
  if (!data) return { ok: false, error: "This questionnaire no longer exists. Go back to the list and refresh." };
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: id ? "psychometric_test.update" : "psychometric_test.create",
    entity: "psychometric_test", entityId: data.id, metadata: { statements: questions.length } });
  refresh();
  return { ok: true, id: data.id, message: id ? "Saved. Candidates who were already sent it keep the version they received." : "Questionnaire created." };
}

/** Archived questionnaires cannot be picked for jobs or sent; jobs using one stop sending it. */
export async function setArchived(input: { id: string; archived: boolean }): Promise<TestResult> {
  const m = await requireHr();
  if (!m) return { ok: false, error: "Only recruiters and admins can change questionnaires." };
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return { ok: false, error: "Unknown questionnaire." };

  const supabase = await createClient();
  const { error } = await supabase.from("psychometric_tests")
    .update({ archived_at: input.archived ? new Date().toISOString() : null }).eq("id", id.data).eq("org_id", m.orgId);
  if (error) {
    console.error("[psychometrics] archive failed:", error);
    return { ok: false, error: "The change could not be saved. Please try again." };
  }
  // A job can't keep sending an archived questionnaire (the gate would wait on a test that never goes out).
  if (input.archived) {
    await supabase.from("jobs").update({ psychometric_test_id: null }).eq("org_id", m.orgId).eq("psychometric_test_id", id.data);
  }
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: input.archived ? "psychometric_test.archive" : "psychometric_test.restore",
    entity: "psychometric_test", entityId: id.data });
  refresh();
  return { ok: true, message: input.archived ? "Archived. Jobs that used it no longer send a questionnaire." : "Restored. You can pick it for jobs again." };
}

/** Delete a questionnaire. Answers already given are kept with each candidate. */
export async function deleteTest(input: { id: string }): Promise<TestResult> {
  const m = await requireHr();
  if (!m) return { ok: false, error: "Only recruiters and admins can delete questionnaires." };
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return { ok: false, error: "Unknown questionnaire." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("psychometric_tests").delete().eq("id", id.data).eq("org_id", m.orgId).select("name");
  if (error) {
    console.error("[psychometrics] delete failed:", error);
    return { ok: false, error: "The questionnaire could not be deleted. Please try again." };
  }
  if (!data?.length) return { ok: false, error: "This questionnaire was already deleted." };
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "psychometric_test.delete", entity: "psychometric_test",
    entityId: id.data, metadata: { name: data[0].name } });
  refresh();
  return { ok: true, message: "Questionnaire deleted." };
}
