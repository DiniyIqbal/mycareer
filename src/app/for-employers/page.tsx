import type { Metadata } from "next";
import Link from "next/link";
import { SkipLink } from "@/components/skip-link";

export const metadata: Metadata = { title: "MyCareer for employers" };

const HIGHLIGHTS = [
  {
    title: "One hiring pipeline",
    body: "Review CVs, track must-have coverage, and move candidates across stages with keyboard and drag-and-drop.",
  },
  {
    title: "Bilingual careers site",
    body: "Publish roles in English and Bahasa Melayu on your own branded careers portal with mobile-friendly applications.",
  },
  {
    title: "PDPA-ready privacy",
    body: "Consent tracking, candidate data requests, retention rules, and audit logs built into the workflow.",
  },
] as const;

/** The product page for HR teams. The site's main address shows the careers site (see next.config). */
export default function ForEmployers() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas text-ink">
      <SkipLink />
      <main id="content" tabIndex={-1} className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-14 outline-none sm:px-6 sm:py-20">
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-accent-soft px-3.5 py-1 text-xs font-semibold text-accent-ink">
          <span aria-hidden className="size-2 rounded-full bg-accent-bright" />
          MyCareer for HR
        </span>
        <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Hire clearly in one calm pipeline.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
          Post a job once, receive every application in one pipeline, and keep candidates informed
          automatically.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href="/login"
            className="inline-flex min-h-12 items-center rounded-full bg-accent px-6 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong">
            Sign in for HR
          </Link>
        </div>

        <section aria-labelledby="highlights-heading" className="mt-12 grid gap-4 sm:grid-cols-3">
          <h2 id="highlights-heading" className="sr-only">Key capabilities</h2>
          {HIGHLIGHTS.map((item) => (
            <div key={item.title} className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
              <h3 className="text-base font-medium leading-snug text-ink">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.body}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
