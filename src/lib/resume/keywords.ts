import { z } from "zod";

/**
 * Resume keyword matching. Deliberately simple and explainable: a score is
 * the share of keyword weight found in the resume text, so HR can always see
 * exactly why a candidate scored what they did. Scores sort and summarise;
 * they never move or reject anyone on their own.
 */

export type Keyword = { term: string; weight: 1 | 2 | 3; required: boolean };

export const WEIGHT_LABEL: Record<Keyword["weight"], string> = { 1: "Nice to have", 2: "Important", 3: "Key" };
export const MAX_KEYWORDS = 40;

export const keywordSchema = z.object({
  term: z.string().trim().min(1, "Keywords cannot be empty").max(120, "Keep each keyword under 120 characters")
    .refine((t) => alternatives(t).length > 0, "Keywords need letters or numbers"),
  weight: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  required: z.boolean(),
});
export const keywordsSchema = z.array(keywordSchema).max(MAX_KEYWORDS, `Up to ${MAX_KEYWORDS} keywords`)
  .refine((list) => new Set(list.map((k) => k.term.toLowerCase())).size === list.length, "Each keyword can be listed once");

/** Stored jobs.keywords → typed list (ignores anything malformed). */
export function readKeywords(value: unknown): Keyword[] {
  const parsed = z.array(keywordSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** "SQL | MySQL" → ["SQL", "MySQL"]: any of them counts as a match. */
export function alternatives(term: string): string[] {
  return term.split("|").map((t) => t.trim()).filter((t) => /[\p{L}\p{N}]/u.test(t));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One case-insensitive pattern per keyword. Matches whole words only (so
 * "Java" does not match "JavaScript"), lets spaces and hyphens in a phrase
 * match either (PDF line breaks, "full-time" vs "full time"), and keeps
 * symbols such as C++, C# and .NET.
 */
function pattern(term: string): RegExp {
  const parts = alternatives(term).map((alt) =>
    alt.split(/[\s-]+/).filter(Boolean).map(escape).join("[\\s\\-]+"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

export type KeywordHit = { keyword: Keyword; index: number; count: number };
export type MatchResult = {
  score: number;               // 0–100, share of keyword weight found
  mustHaves: { met: number; total: number };
  matched: KeywordHit[];
  missing: Keyword[];
};

export function matchResume(text: string, keywords: Keyword[]): MatchResult {
  const total = keywords.reduce((s, k) => s + k.weight, 0);
  const matched: KeywordHit[] = [];
  const missing: Keyword[] = [];
  let found = 0;
  keywords.forEach((keyword, index) => {
    const count = text ? (text.match(pattern(keyword.term)) ?? []).length : 0;
    if (count > 0) { matched.push({ keyword, index, count }); found += keyword.weight; }
    else missing.push(keyword);
  });
  const required = keywords.filter((k) => k.required);
  return {
    score: total ? Math.round((100 * found) / total) : 0,
    mustHaves: { met: required.filter((k) => !missing.includes(k)).length, total: required.length },
    matched,
    missing,
  };
}

export type Segment = { text: string; keyword?: number };

/** The resume text split into plain and highlighted parts (keyword = index in the list). */
export function highlight(text: string, keywords: Keyword[]): Segment[] {
  const spans: { start: number; end: number; keyword: number }[] = [];
  keywords.forEach((k, keyword) => {
    for (const m of text.matchAll(pattern(k.term))) spans.push({ start: m.index, end: m.index + m[0].length, keyword });
  });
  // Earliest first; for overlaps keep the longer match.
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Segment[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start < at) continue;
    if (s.start > at) out.push({ text: text.slice(at, s.start) });
    out.push({ text: text.slice(s.start, s.end), keyword: s.keyword });
    at = s.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const STOP = new Set(["and", "or", "the", "with", "for", "a", "an", "of", "in", "to", "dan", "atau", "yang", "untuk", "dengan"]);

/**
 * Starting suggestions from the job description: **bold** phrases (the
 * recruiter template bolds key requirements) and acronym-like terms such as
 * SQL, SPM, AutoCAD, C++. HR picks which to keep.
 */
export function suggestKeywords(description: string, existing: Keyword[]): string[] {
  const have = new Set(existing.flatMap((k) => alternatives(k.term).map((a) => a.toLowerCase())));
  const found: string[] = [];
  const add = (raw: string) => {
    const t = raw.trim().replace(/[.,;:]+$/, "");
    if (t.length < 2 || t.length > 60 || STOP.has(t.toLowerCase()) || /^\d+$/.test(t)) return;
    if (have.has(t.toLowerCase()) || found.some((f) => f.toLowerCase() === t.toLowerCase())) return;
    found.push(t);
  };
  for (const m of description.matchAll(/\*\*(.+?)\*\*/g)) add(m[1]);
  for (const m of description.matchAll(/(?<![\p{L}\p{N}])([\p{L}\p{N}][\p{L}\p{N}.]*(?:\+\+|#)?)(?![\p{L}\p{N}])/gu)) {
    const w = m[1];
    const caps = (w.match(/\p{Lu}/gu) ?? []).length;
    if ((caps >= 2 && /\p{Lu}/u.test(w[0])) || /(\+\+|#)$/.test(w)) add(w);
  }
  return found.slice(0, 15);
}

/** Tailwind classes for a score chip: three bands; the number is always shown too. */
export function scoreTone(score: number): string {
  if (score >= 70) return "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200";
  if (score >= 40) return "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200";
  return "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200";
}

/** Median of a list of numbers (0 for an empty list). */
export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}
