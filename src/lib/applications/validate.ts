import { z } from "zod";
import type { CareersDict } from "@/lib/i18n/careers";
import type { ScreeningQuestion } from "@/lib/jobs/schema";

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export const RESUME_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;
export type ResumeKind = keyof typeof RESUME_TYPES;

export const RESUME_ACCEPT = `.pdf,.docx,${RESUME_TYPES.pdf},${RESUME_TYPES.docx}`;

type Errors = CareersDict["errors"];

/** Applicant details from the public form (AP-03), with messages in the candidate's language. */
export const applicantInput = (e: Errors) => z.object({
  full_name: z
    .string({ error: e.fullName })
    .trim()
    .min(2, e.fullName)
    .max(200, e.nameLong),
  email: z
    .string({ error: e.email })
    .trim()
    .toLowerCase()
    .pipe(z.email(e.emailInvalid))
    .refine((v) => v.length <= 254, e.emailLong),
  phone: z
    .string()
    .trim()
    .max(30, e.phoneLong)
    .transform((v, ctx) => {
      if (!v) return "";
      const phone = normalizePhone(v);
      if (!phone) ctx.addIssue({ code: "custom", message: e.phoneInvalid });
      return phone ?? "";
    })
    .default(""),
  consent: z.literal("on", { error: e.consent }),
  notice_id: z.uuid({ error: e.notice }),
  timezone: z.string().max(64).default(""),
  source: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => (/^[a-z0-9_-]{1,40}$/.test(v) ? v : "careers_page"))
    .default("careers_page"),
});
export type ApplicantInput = z.infer<ReturnType<typeof applicantInput>>;

export const answerField = (id: string) => `q_${id}`;

export type StoredAnswer = { question: string; answer: string };

/**
 * Checks answers against the job's screening questions. Answers are stored
 * with the question text as it was asked, so later edits to the job do not
 * change what the applicant appears to have answered.
 */
export function validateAnswers(
  questions: ScreeningQuestion[],
  get: (field: string) => string | null,
  e: Errors,
): { answers: Record<string, StoredAnswer>; errors: Record<string, string> } {
  const answers: Record<string, StoredAnswer> = {};
  const errors: Record<string, string> = {};

  for (const q of questions) {
    const field = answerField(q.id);
    const value = (get(field) ?? "").trim();
    if (!value) {
      if (q.required) errors[field] = e.answerRequired;
      continue;
    }
    if (q.type === "yes_no" && value !== "yes" && value !== "no") {
      errors[field] = e.answerYesNo;
    } else if (q.type === "choice" && !(q.options ?? []).includes(value)) {
      errors[field] = e.answerChoice;
    } else if (q.type === "text" && value.length > 2000) {
      errors[field] = e.answerLong;
    } else {
      answers[q.id] = { question: q.label, answer: value };
    }
  }
  return { answers, errors };
}

/** Quick check on the browser's view of the file, before uploading. */
export function resumeProblem(file: { name: string; size: number } | null, e: Errors): string | null {
  if (!file || file.size === 0) return e.resumeMissing;
  if (file.size > MAX_RESUME_BYTES) return e.resumeSize;
  if (!/\.(pdf|docx)$/i.test(file.name)) return e.resumeType;
  return null;
}

/**
 * Accepts the ways Malaysians write their number — 012-345 6789,
 * 011-5734 9423, +60 12-345 6789, 6012…, 03-1234 5678 — and international
 * numbers with a + prefix. Spaces, dashes, dots and brackets are ignored.
 * Malaysian numbers are stored in one format (+60 12-345 6789) so HR sees
 * them consistently and tel: links work; others as +<digits>.
 * Returns null when it is not a plausible phone number.
 */
export function normalizePhone(input: string): string | null {
  const raw = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  const plus = raw.startsWith("+");

  // Malaysian: 0…, 60…, or +60…
  let national: string | null = null;
  if (!plus && digits.startsWith("0")) national = digits.slice(1);
  else if (digits.startsWith("60") && (plus || digits.length >= 10)) national = digits.slice(2).replace(/^0/, "");
  if (national !== null) {
    // Mobile 1X + 7–8 digits (012-345 6789, 011-5734 9423); landline 3–9 + 7–8 digits (03-1234 5678, 082-123 456)
    if (!/^(1\d{8,9}|[3-9]\d{7,8})$/.test(national)) return null;
    const prefixLength = national.startsWith("1") || national.startsWith("8") ? 2 : 1;
    const area = national.slice(0, prefixLength);
    const rest = national.slice(prefixLength);
    return `+60 ${area}-${rest.slice(0, -4)} ${rest.slice(-4)}`;
  }
  // Other countries: + and 7–15 digits (E.164)
  if (plus && /^[1-9]\d{6,14}$/.test(digits)) return `+${digits}`;
  return null;
}

/**
 * Identifies the file from its contents, not its name or the browser's MIME
 * type, which applicants (or attackers) control.
 */
export function detectResumeKind(bytes: Uint8Array): ResumeKind | null {
  const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (startsWith([0x50, 0x4b, 0x03, 0x04])) {
    // A ZIP; a Word document has a word/document.xml entry. Entry names are
    // stored uncompressed in the ZIP directory, so a byte search finds them.
    return indexOf(bytes, "word/document.xml") >= 0 ? "docx" : null;
  }
  return null;
}

function indexOf(haystack: Uint8Array, needle: string): number {
  const n = Array.from(needle, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i <= haystack.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (haystack[i + j] !== n[j]) continue outer;
    return i;
  }
  return -1;
}

export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
