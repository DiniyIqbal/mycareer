import type { ReactNode } from "react";

const TONES = {
  success: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  warning: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  danger: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  info: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  neutral: "bg-surface-muted text-ink",
} as const;

/** Pill badge: 12px semibold, always carries a text label. */
export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${TONES[tone]}`}>{children}</span>;
}

/** Match score bands: 70+ high, 40–69 mid, under 40 low. */
export function ScoreBadge({ score }: { score: number }) {
  const tone = score >= 70 ? "success" : score >= 40 ? "warning" : "neutral";
  return <Badge tone={tone}>{score}%<span className="sr-only"> match</span></Badge>;
}
