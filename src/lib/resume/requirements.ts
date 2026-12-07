import { z } from "zod";
import { alternatives, type MatchResult } from "./keywords";

/**
 * Structured job requirements and the candidate scorecard.
 *
 * HR sets what a job needs (experience, education, languages); the CV text is
 * read with simple, explainable rules (date ranges, qualification names,
 * language names in English and Malay). Each requirement gets a result —
 * met, partly met, not met, or not found — with the CV lines it was based on,
 * and they combine with the keyword score into one overall score. Scores help
 * HR sort; they never move or reject anyone.
 */

export const EDU_LEVELS = ["spm", "stpm", "diploma", "degree", "master", "phd"] as const;
export type EduLevel = (typeof EDU_LEVELS)[number];
export const EDU_LABEL: Record<EduLevel, string> = {
  spm: "SPM / O-Level",
  stpm: "STPM / A-Level / Foundation",
  diploma: "Diploma",
  degree: "Bachelor's degree",
  master: "Master's degree",
  phd: "PhD",
};

/** Common languages in Malaysian CVs, with the names people write them as. */
export const LANGUAGES: Record<string, string[]> = {
  "Bahasa Melayu": ["Bahasa Melayu", "Bahasa Malaysia", "Malay", "Melayu"],
  English: ["English", "Bahasa Inggeris", "Inggeris"],
  Mandarin: ["Mandarin", "Chinese", "Bahasa Cina", "Bahasa Mandarin"],
  Tamil: ["Tamil", "Bahasa Tamil"],
  Cantonese: ["Cantonese", "Kantonis"],
  Hokkien: ["Hokkien"],
  Arabic: ["Arabic", "Bahasa Arab"],
  Japanese: ["Japanese", "Bahasa Jepun"],
  Korean: ["Korean", "Bahasa Korea"],
};

export type Requirements = {
  experience?: { years: number; required: boolean };
  education?: { level: EduLevel; required: boolean };
  languages?: { names: string[]; required: boolean };
};

export const requirementsSchema = z.object({
  experience: z.object({ years: z.number().min(0.5, "Experience must be at least half a year").max(40), required: z.boolean() }).optional(),
  education: z.object({ level: z.enum(EDU_LEVELS), required: z.boolean() }).optional(),
  languages: z.object({
    names: z.array(z.string().trim().min(1).max(60)).min(1, "Choose at least one language").max(10),
    required: z.boolean(),
  }).optional(),
});

export function readRequirements(value: unknown): Requirements {
  const parsed = requirementsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

export const hasRequirements = (r: Requirements) => !!(r.experience || r.education || r.languages);

// ---------------------------------------------------------------- CV reading

const MONTHS: [RegExp, number][] = [
  [/^jan/, 0], [/^feb/, 1], [/^(mar|mac)/, 2], [/^apr/, 3], [/^(may|mei)/, 4], [/^jun/, 5],
  [/^(jul)/, 6], [/^(aug|ogo)/, 7], [/^sep/, 8], [/^(oct|okt)/, 9], [/^nov/, 10], [/^(dec|dis)/, 11],
];
const MONTH = "(jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch)?|mac|apr(?:il)?|may|mei|june?|jul(?:y|ai)?|aug(?:ust)?|ogos|sept?(?:ember)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dis(?:ember)?)";
const DATE = `(?:${MONTH}\\.?,?\\s+|(\\d{1,2})\\s*[/.-]\\s*)?((?:19|20)\\d{2})`;
const NOW = "(present|current|currently|now|today|to date|date|kini|sekarang|masa kini|hingga kini)";
const RANGE = new RegExp(`${DATE}\\s*(?:-|–|—|to|until|till|hingga|sehingga|sampai)\\s*(?:${DATE}|${NOW})`, "giu");
const CLAIM = /(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?|tahun)\s+(?:of\s+)?(?:working\s+|work\s+|relevant\s+|industry\s+|professional\s+)?(?:experience|pengalaman)|pengalaman\s+(?:kerja\s+)?(?:selama\s+)?(\d{1,2})\s*tahun/giu;

const monthIndex = (name: string | undefined, num: string | undefined): number | null => {
  if (name) { const n = name.toLowerCase(); return MONTHS.find(([re]) => re.test(n))?.[1] ?? null; }
  if (num) { const m = Number(num); return m >= 1 && m <= 12 ? m - 1 : null; }
  return null;
};

type Section = "experience" | "education" | "other" | null;
const EXP_HEAD = /^(?:(?:work(?:ing)?|professional|employment|career|job|relevant)\s+)?(?:experience|history)s?$|^employment(?:\s+history)?$|^career(?:\s+history)?$|^pengalaman(?:\s+(?:kerja|pekerjaan))?$/i;
const EDU_HEAD = /^(?:education(?:al)?(?:\s+background)?|academic(?:\s+(?:qualifications?|background))?|qualifications?|pendidikan|kelayakan(?:\s+akademik)?|latar belakang pendidikan)$/i;
const OTHER_HEAD = /^(?:skills?|kemahiran|languages?|bahasa|references?|rujukan|projects?|certifications?|certificates?|sijil|achievements?|awards?|interests?|hobbies|personal(?:\s+(?:details|information|particulars))?|maklumat diri|profile|summary|objective|activities|co-?curricular|ko-?kurikulum)$/i;

/** Splits CV lines into sections by their headings (experience / education / other). */
function sections(text: string): { line: string; section: Section }[] {
  let current: Section = null;
  return text.split("\n").map((raw) => {
    const head = raw.trim().replace(/[:：]$/, "").trim();
    if (head.length <= 40) {
      if (EXP_HEAD.test(head)) current = "experience";
      else if (EDU_HEAD.test(head)) current = "education";
      else if (OTHER_HEAD.test(head)) current = "other";
    }
    return { line: raw, section: current };
  });
}

export type ExperienceFound = { years: number | null; source: "dates" | "stated" | null; evidence: string[] };

/**
 * Years of work experience: date ranges in the work-history section
 * (overlaps counted once), or anywhere outside education if the CV has no
 * such heading; otherwise the largest "N years of experience" statement.
 */
export function findExperience(text: string, now: Date): ExperienceFound {
  const nowMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const lines = sections(text);
  const hasExpSection = lines.some((l) => l.section === "experience");
  const intervals: [number, number][] = [];
  const evidence: string[] = [];
  for (const { line, section } of lines) {
    if (hasExpSection ? section !== "experience" : section === "education") continue;
    for (const m of line.matchAll(RANGE)) {
      const [, sMonName, sMonNum, sYear, eMonName, eMonNum, eYear, nowWord] = m;
      const sMon = monthIndex(sMonName, sMonNum);
      const start = Number(sYear) * 12 + (sMon ?? 0);
      let end: number;
      if (nowWord) end = nowMonth;
      else {
        const eMon = monthIndex(eMonName, eMonNum);
        end = Number(eYear) * 12 + (eMon ?? (sMon === null ? 0 : 11));
        if (eMon !== null) end += 1; // "Jan 2020 – Mar 2020" is three months
      }
      if (end <= start) end = start + 6; // "2021 – 2021": count half a year
      if (end > nowMonth + 1 || start < 1950 * 12) continue;
      intervals.push([start, Math.min(end, nowMonth)]);
      if (evidence.length < 6) evidence.push(line.trim().slice(0, 160));
    }
  }
  if (intervals.length) {
    intervals.sort((a, b) => a[0] - b[0]);
    let months = 0, [cs, ce] = intervals[0];
    for (const [s, e] of intervals.slice(1)) {
      if (s <= ce) ce = Math.max(ce, e);
      else { months += ce - cs; [cs, ce] = [s, e]; }
    }
    months += ce - cs;
    return { years: Math.round((months / 12) * 10) / 10, source: "dates", evidence };
  }
  let claimed: number | null = null;
  const claimEvidence: string[] = [];
  for (const { line } of lines) {
    for (const m of line.matchAll(CLAIM)) {
      const n = Number(m[1] ?? m[2]);
      if (n > 0 && n <= 50) { claimed = Math.max(claimed ?? 0, n); if (claimEvidence.length < 3) claimEvidence.push(line.trim().slice(0, 160)); }
    }
  }
  return claimed === null ? { years: null, source: null, evidence: [] } : { years: claimed, source: "stated", evidence: claimEvidence };
}

const EDU_PATTERNS: [EduLevel, RegExp][] = [
  ["phd", /\b(?:ph\.?\s?d|doctor of philosophy|doktor falsafah|doctorate)\b/i],
  ["master", /\b(?:master'?s?\s+(?:of|in|degree)|masters\b|mba\b|m\.?sc\b|m\.?eng\b)|\bsarjana\b(?!\s+muda)/i],
  ["degree", /\b(?:bachelor'?s?|b\.?sc\b|b\.?eng\b|bba\b|ijazah|sarjana muda|degree\b|honours)|\(hons?\.?\)/i],
  ["diploma", /\bdiploma\b/i],
  ["stpm", /\b(?:stpm|a[- ]levels?|matriculation|matrikulasi|foundation in|asasi|uec)\b/i],
  ["spm", /\b(?:spm|o[- ]levels?|igcse|svm)\b/i],
];

export type EducationFound = { level: EduLevel | null; evidence: string[] };

/** Highest qualification named in the CV. */
export function findEducation(text: string): EducationFound {
  const lines = text.split("\n");
  for (const [level, re] of EDU_PATTERNS) {
    const hits = lines.filter((l) => re.test(l)).map((l) => l.trim().slice(0, 160));
    if (hits.length) return { level, evidence: hits.slice(0, 3) };
  }
  return { level: null, evidence: [] };
}

/** "Mandarin" → Mandarin | Chinese | Bahasa Cina …; anything else as typed (| alternatives allowed). */
export const languageAliases = (name: string): string[] => LANGUAGES[name] ?? alternatives(name);

const wordPattern = (alts: string[]) => new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${alts.map((a) => a.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")).join("|")})(?![\\p{L}\\p{N}])`, "iu");

export function findLanguages(text: string, names: string[]): { found: string[]; missing: string[]; evidence: string[] } {
  const found: string[] = [], missing: string[] = [], evidence: string[] = [];
  const lines = text.split("\n");
  for (const name of names) {
    const re = wordPattern(languageAliases(name));
    const line = lines.find((l) => re.test(l));
    if (line) { found.push(name); if (evidence.length < 4 && !evidence.includes(line.trim())) evidence.push(line.trim().slice(0, 160)); }
    else missing.push(name);
  }
  return { found, missing, evidence };
}

// ---------------------------------------------------------------- scorecard

export type PartStatus = "met" | "partly" | "missing" | "unknown";
export type ScorePart = {
  key: "skills" | "experience" | "education" | "languages";
  label: string;
  needed: string;
  found: string;
  status: PartStatus;
  fraction: number;   // 0–1
  required: boolean;  // a must-have
  evidence: string[]; // CV lines (shown only in the audited resume view)
};
export type Scorecard = { overall: number; parts: ScorePart[]; missingMustHaves: string[]; experienceYears: number | null; education: EduLevel | null };

const WEIGHTS: Record<ScorePart["key"], number> = { skills: 40, experience: 25, education: 20, languages: 15 };
const fmtYears = (y: number) => `${Number.isInteger(y) ? y : y.toFixed(1)} ${y === 1 ? "year" : "years"}`;

/**
 * Combines the keyword result and the structured requirements into one score.
 * Only the parts the job uses count; weights are rescaled to 100.
 */
export function buildScorecard(text: string, req: Requirements, keywords: MatchResult | null, keywordCount: number, now: Date): Scorecard {
  const parts: ScorePart[] = [];
  const missingMustHaves: string[] = [];

  if (keywords && keywordCount > 0) {
    const status: PartStatus = keywords.missing.length === 0 ? "met" : keywords.matched.length ? "partly" : "missing";
    parts.push({ key: "skills", label: "Skills (keywords)", needed: `${keywordCount} ${keywordCount === 1 ? "keyword" : "keywords"}`,
      found: `${keywords.matched.length} of ${keywordCount} (${keywords.score}%)`, status, fraction: keywords.score / 100,
      required: keywords.mustHaves.total > 0, evidence: [] });
    for (const k of keywords.missing) if (k.required) missingMustHaves.push(k.term);
  }

  const exp = findExperience(text, now);
  if (req.experience) {
    const need = req.experience.years;
    const y = exp.years;
    const status: PartStatus = y === null ? "unknown" : y >= need ? "met" : y >= need / 2 ? "partly" : "missing";
    parts.push({ key: "experience", label: "Work experience", needed: `${fmtYears(need)}+`,
      found: y === null ? "No dates found" : `${fmtYears(y)}${exp.source === "stated" ? " (as stated)" : ""}`,
      status, fraction: y === null ? 0 : Math.min(1, y / need), required: req.experience.required, evidence: exp.evidence });
    if (req.experience.required && status !== "met") missingMustHaves.push(`${fmtYears(need)} experience`);
  }

  const edu = findEducation(text);
  if (req.education) {
    const need = EDU_LEVELS.indexOf(req.education.level);
    const have = edu.level ? EDU_LEVELS.indexOf(edu.level) : -1;
    const status: PartStatus = have < 0 ? "unknown" : have >= need ? "met" : have === need - 1 ? "partly" : "missing";
    parts.push({ key: "education", label: "Education", needed: `${EDU_LABEL[req.education.level]} or higher`,
      found: edu.level ? EDU_LABEL[edu.level] : "Not found", status,
      fraction: status === "met" ? 1 : status === "partly" ? 0.5 : 0, required: req.education.required, evidence: edu.evidence });
    if (req.education.required && status !== "met") missingMustHaves.push(EDU_LABEL[req.education.level]);
  }

  if (req.languages) {
    const lang = findLanguages(text, req.languages.names);
    const total = req.languages.names.length;
    const status: PartStatus = lang.missing.length === 0 ? "met" : lang.found.length ? "partly" : "missing";
    parts.push({ key: "languages", label: "Languages", needed: req.languages.names.join(", "),
      found: lang.found.length ? lang.found.join(", ") : "None found", status, fraction: lang.found.length / total,
      required: req.languages.required, evidence: lang.evidence });
    if (req.languages.required) missingMustHaves.push(...lang.missing);
  }

  const weight = parts.reduce((s, p) => s + WEIGHTS[p.key], 0);
  const overall = weight ? Math.round(parts.reduce((s, p) => s + WEIGHTS[p.key] * p.fraction, 0) * 100 / weight) : 0;
  return { overall, parts, missingMustHaves, experienceYears: exp.years, education: edu.level };
}

export const STATUS_LABEL: Record<PartStatus, string> = { met: "Met", partly: "Partly met", missing: "Not met", unknown: "Not found in CV" };
