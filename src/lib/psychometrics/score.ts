/**
 * Psychometric questionnaires: agree/disagree statements on a 1–5 scale,
 * grouped by trait. Pure functions, shared by the HR app and the applicant
 * portal (unit tests: scripts/test-psychometrics.mjs).
 *
 * Scores describe how a candidate answered. They help HR prepare questions
 * for the interview; they are never a pass mark or a decision.
 */

export type Question = {
  id: string;
  text_en: string;
  text_ms: string | null;
  /** What the statement is about, e.g. "Teamwork". Statements with the same trait are averaged together. */
  trait: string;
  /** Agreeing means less of the trait ("I find routine work frustrating"): 5 counts as 1. */
  reverse: boolean;
};

export type Snapshot = {
  name: string;
  name_ms: string | null;
  intro_en: string;
  intro_ms: string | null;
  questions: Question[];
};

/** Question id → 1..5. */
export type Answers = Record<string, number>;

export type AssignmentStatus = "sent" | "in_progress" | "submitted" | "waived" | "cancelled";
/** What a person sees: an open questionnaire past its due date is "overdue". */
export type ShownStatus = AssignmentStatus | "overdue";

export const SCALE = [1, 2, 3, 4, 5] as const;

export const SCALE_LABELS = {
  en: ["Strongly disagree", "Disagree", "Neither agree nor disagree", "Agree", "Strongly agree"],
  ms: ["Sangat tidak setuju", "Tidak setuju", "Tidak pasti", "Setuju", "Sangat setuju"],
} as const;

export const MAX_QUESTIONS = 100;

export const isOpen = (status: string) => status === "sent" || status === "in_progress";

export function shownStatus(status: string, dueAt: string, now = Date.now()): ShownStatus {
  if (isOpen(status) && Date.parse(dueAt) < now) return "overdue";
  return status as ShownStatus;
}

/** HR wording for each state (sentence case, plain). */
export const STATUS_LABEL: Record<ShownStatus, string> = {
  sent: "Sent, not started",
  in_progress: "In progress",
  overdue: "Overdue",
  submitted: "Submitted",
  waived: "Skipped by HR",
  cancelled: "Cancelled",
};

/** Badge tone per state: colour is always paired with the label above. */
export const STATUS_TONE: Record<ShownStatus, "success" | "warning" | "danger" | "info" | "neutral"> = {
  sent: "info",
  in_progress: "info",
  overdue: "warning",
  submitted: "success",
  waived: "neutral",
  cancelled: "neutral",
};

/** Keeps only answers to questions in the snapshot, as whole numbers 1–5. */
export function cleanAnswers(questions: Question[], raw: unknown): Answers {
  const ids = new Set(questions.map((q) => q.id));
  const out: Answers = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = typeof v === "string" ? Number(v) : v;
    if (ids.has(id) && typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5) out[id] = n;
  }
  return out;
}

export function progress(questions: Question[], answers: Answers) {
  const answered = questions.filter((q) => answers[q.id] !== undefined).length;
  return { answered, total: questions.length, complete: questions.length > 0 && answered === questions.length };
}

export type TraitScore = {
  trait: string;
  /** Average on the 1–5 scale, one decimal; null when no statement for it was answered. */
  average: number | null;
  answered: number;
  statements: number;
};

/** Average per trait, in the order traits first appear. Reverse statements are flipped (6 − answer). */
export function traitScores(questions: Question[], answers: Answers): TraitScore[] {
  const byTrait = new Map<string, { sum: number; answered: number; statements: number }>();
  for (const q of questions) {
    const trait = q.trait.trim() || "General";
    const t = byTrait.get(trait) ?? { sum: 0, answered: 0, statements: 0 };
    t.statements++;
    const a = answers[q.id];
    if (a !== undefined) {
      t.sum += q.reverse ? 6 - a : a;
      t.answered++;
    }
    byTrait.set(trait, t);
  }
  return [...byTrait].map(([trait, t]) => ({
    trait,
    average: t.answered ? Math.round((10 * t.sum) / t.answered) / 10 : null,
    answered: t.answered,
    statements: t.statements,
  }));
}

/** Plain-language reading of a trait average, for HR. Low/high, never good/bad. */
export function traitBand(average: number): "lower" | "middle" | "higher" {
  return average < 2.5 ? "lower" : average > 3.5 ? "higher" : "middle";
}

/** Reads a stored snapshot defensively (it is jsonb). */
export function readSnapshot(raw: unknown): Snapshot {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Snapshot>;
  const questions = Array.isArray(s.questions) ? s.questions.filter(isQuestion) : [];
  return {
    name: typeof s.name === "string" ? s.name : "Questionnaire",
    name_ms: typeof s.name_ms === "string" ? s.name_ms : null,
    intro_en: typeof s.intro_en === "string" ? s.intro_en : "",
    intro_ms: typeof s.intro_ms === "string" ? s.intro_ms : null,
    questions,
  };
}

function isQuestion(q: unknown): q is Question {
  const x = q as Question;
  return !!x && typeof x.id === "string" && typeof x.text_en === "string" && typeof x.trait === "string";
}

/** The statement in the candidate's language, falling back to English. */
export const questionText = (q: Question, lang: "en" | "ms") => (lang === "ms" && q.text_ms ? q.text_ms : q.text_en);
