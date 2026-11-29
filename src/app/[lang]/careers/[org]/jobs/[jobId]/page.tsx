import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { publicEnv } from "@/lib/env";
import { careersHref, dict, isLang, type CareersDict, type Lang } from "@/lib/i18n/careers";
import { jobPostingJsonLd, serializeJsonLd } from "@/lib/jobs/json-ld";
import { getOrganisationBySlug, getPublishedJob } from "@/lib/jobs/queries";
import { ApplyLink, ApplyLinkFallback } from "./apply-link";
import { LangScope } from "@/app/[lang]/lang-scope";

// Cached via `use cache` in the queries (ISR with Cache Components). Crawlers
// such as Googlebot get a fully rendered page, including the JSON-LD.

type Props = PageProps<"/[lang]/careers/[org]/jobs/[jobId]">;

async function load(params: Props["params"]) {
  const { org: slug, jobId, lang } = await params;
  if (!isLang(lang)) return null;
  const org = await getOrganisationBySlug(slug);
  if (!org) return null;
  const job = await getPublishedJob(org.id, jobId);
  const site = publicEnv.siteUrl();
  const url = (l: Lang) => `${site}${careersHref(l, org.slug, `/jobs/${jobId}`)}`;
  return job ? { lang, org, job, url: url(lang), alternates: { en: url("en"), ms: url("ms") } } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props.params);
  if (!data) return {};
  const { lang, org, job, url, alternates } = data;
  const title = dict(lang).meta.job(job.title, org.name);
  return {
    title,
    description: job.description.slice(0, 160),
    alternates: { canonical: url, languages: alternates },
    openGraph: { title, url, type: "website" },
  };
}

function formatSalary(t: CareersDict, lang: Lang, min: number | null, max: number | null, currency: string, period: string | null) {
  if (!period || (min == null && max == null)) return null;
  const fmt = (n: number) =>
    new Intl.NumberFormat(lang === "ms" ? "ms-MY" : "en-MY", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  const range = min != null && max != null ? `${fmt(min)} – ${fmt(max)}` : fmt((min ?? max)!);
  return `${range} ${t.salaryPer[period as keyof CareersDict["salaryPer"]] ?? ""}`.trim();
}

export default function JobPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <LangScope params={props.params}><JobDetails params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function JobDetails({ params }: Pick<Props, "params">) {
  const data = await load(params);
  if (!data) notFound();
  const { lang, org, job, url } = data;
  const t = dict(lang);
  const salary = formatSalary(t, lang, job.salary_min, job.salary_max, job.salary_currency, job.salary_period);
  const applyHref = careersHref(lang, org.slug, `/jobs/${job.id}/apply`);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jobPostingJsonLd(job, org, url)) }}
      />
      <Link href={careersHref(lang, org.slug)} className="text-sm text-zinc-500 hover:underline">
        {t.job.allJobs(org.name)}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">{job.title}</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        {[job.location, t.workplace[job.workplace_type], t.employment[job.employment_type], salary].filter(Boolean).join(" · ")}
      </p>
      <Apply href={applyHref} label={t.job.apply} />
      <article className="mt-8 whitespace-pre-line leading-7">{job.description}</article>
      <div className="mt-10 border-t border-zinc-200 pt-6 dark:border-zinc-800">
        <Apply href={applyHref} label={t.job.apply} />
      </div>
    </>
  );
}

const applyClass =
  "inline-block w-full rounded-md bg-zinc-900 px-6 py-3 text-center font-medium text-white sm:w-auto dark:bg-white dark:text-zinc-900";

function Apply({ href, label }: { href: string; label: string }) {
  return (
    <div className="mt-6">
      <Suspense fallback={<ApplyLinkFallback href={href} className={applyClass} label={label} />}>
        <ApplyLink href={href} className={applyClass} label={label} />
      </Suspense>
    </div>
  );
}
