// Dashboard summary of resume match scores across a company's open jobs.
// Pure: takes scores already computed at request time (see scores.ts).
import { median } from "./keywords";
import type { Scorecard } from "./requirements";

export type ResumeState = "none" | "pending" | "done" | "empty" | "failed";

export type OverviewJob = { id: string; title: string; location: string | null; hasCriteria: boolean };
export type OverviewApp = {
  id: string;
  jobId: string;
  candidateId: string;
  name: string;
  stageKind: string;
  stageName: string;
  state: ResumeState;
  card: Scorecard | null;
};

/** Score bands, matching the colours of the match badges. */
export type Bands = { high: number; mid: number; low: number };
export const bandOf = (score: number): keyof Bands => (score >= 70 ? "high" : score >= 40 ? "mid" : "low");

export type JobOverview = {
  id: string;
  title: string;
  location: string | null;
  hasCriteria: boolean;
  applicants: number;
  scored: number;
  average: number | null;
  median: number | null;
  bands: Bands;
  /** Scored CVs for a job with must-haves, and how many of those meet them all. */
  mustHave: { scored: number; met: number };
  unread: number;      // CV not read yet (the Insights page reads them)
  unreadable: number;  // no text found (scanned) or could not be read
};

export type TopMatch = {
  applicationId: string;
  candidateId: string;
  name: string;
  jobId: string;
  jobTitle: string;
  stageName: string;
  score: number;
  missingMustHaves: string[];
};

export type Overview = {
  scored: number;
  average: number | null;
  median: number | null;
  bands: Bands;
  mustHave: { scored: number; met: number };
  jobs: JobOverview[];
  top: TopMatch[];
  unread: number;
  unreadable: number;
  jobsWithoutCriteria: { id: string; title: string }[];
};

/** Stages where a candidate is still waiting for someone to look at them. */
export const REVIEW_STAGES = new Set(["new", "under_review"]);

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const hasMustHaves = (card: Scorecard) => card.parts.some((p) => p.required);

export function buildOverview(jobs: OverviewJob[], apps: OverviewApp[], topLimit = 8): Overview {
  const byJob = new Map<string, OverviewApp[]>();
  for (const a of apps) (byJob.get(a.jobId) ?? byJob.set(a.jobId, []).get(a.jobId)!).push(a);
  const titles = new Map(jobs.map((j) => [j.id, j.title]));

  const all: number[] = [];
  const bands: Bands = { high: 0, mid: 0, low: 0 };
  const mustHave = { scored: 0, met: 0 };
  let unread = 0, unreadable = 0;

  const jobRows: JobOverview[] = jobs.map((j) => {
    const list = byJob.get(j.id) ?? [];
    const scores: number[] = [];
    const jb: Bands = { high: 0, mid: 0, low: 0 };
    const jm = { scored: 0, met: 0 };
    let ju = 0, jx = 0;
    if (j.hasCriteria) {
      for (const a of list) {
        if (a.state === "pending") ju++;
        if (a.state === "empty" || a.state === "failed") jx++;
        if (!a.card) continue;
        scores.push(a.card.overall);
        jb[bandOf(a.card.overall)]++;
        if (hasMustHaves(a.card)) { jm.scored++; if (!a.card.missingMustHaves.length) jm.met++; }
      }
    }
    all.push(...scores);
    for (const k of ["high", "mid", "low"] as const) bands[k] += jb[k];
    mustHave.scored += jm.scored; mustHave.met += jm.met;
    unread += ju; unreadable += jx;
    return {
      id: j.id, title: j.title, location: j.location, hasCriteria: j.hasCriteria,
      applicants: list.length, scored: scores.length,
      average: avg(scores), median: scores.length ? median(scores) : null,
      bands: jb, mustHave: jm, unread: ju, unreadable: jx,
    };
  });

  const top: TopMatch[] = apps
    .filter((a) => a.card && REVIEW_STAGES.has(a.stageKind) && titles.has(a.jobId))
    .map((a) => ({
      applicationId: a.id, candidateId: a.candidateId, name: a.name, jobId: a.jobId, jobTitle: titles.get(a.jobId)!,
      stageName: a.stageName, score: a.card!.overall, missingMustHaves: a.card!.missingMustHaves,
    }))
    // Best match first; among equal scores, those meeting every must-have first, then by name.
    .sort((x, y) => y.score - x.score || x.missingMustHaves.length - y.missingMustHaves.length || x.name.localeCompare(y.name))
    .slice(0, topLimit);

  return {
    scored: all.length, average: avg(all), median: all.length ? median(all) : null, bands, mustHave,
    jobs: jobRows, // same order as given (newest job first)
    top, unread, unreadable,
    jobsWithoutCriteria: jobs.filter((j) => !j.hasCriteria).map((j) => ({ id: j.id, title: j.title })),
  };
}
