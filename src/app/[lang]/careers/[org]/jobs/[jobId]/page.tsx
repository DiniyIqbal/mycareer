import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LangScope } from "@/app/[lang]/lang-scope";
import { JobDescription } from "@/components/job-description";
import { CareersSkeleton } from "@/components/ui/states";
import { publicEnv } from "@/lib/env";
import { careersHref, dict, formatCareersDate, formatSalary, isLang, type Lang } from "@/lib/i18n/careers";
import { descriptionToText } from "@/lib/jobs/description";
import { jobPostingJsonLd, serializeJsonLd } from "@/lib/jobs/json-ld";
import { getOrganisationBySlug, getPublishedJob } from "@/lib/jobs/queries";
import { ApplyLink, ApplyLinkFallback } from "./apply-link";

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
    description: descriptionToText(job.description).slice(0, 160),
    alternates: { canonical: url, languages: alternates },
    openGraph: { title, url, type: "website" },
  };
}

export default function JobPage(props: Props) {
  return (
    <main>
      <Suspense fallback={<CareersSkeleton />}>
        <LangScope params={props.params}><JobDetails params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

const applyClass = "inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand px-6 py-3 text-center font-semibold text-white outline-offset-2 transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-brand";

function Apply({ href, label }: { href: string; label: string }) {
  return (
    <Suspense fallback={<ApplyLinkFallback href={href} className={applyClass} label={label} />}>
      <ApplyLink href={href} className={applyClass} label={label} />
    </Suspense>
  );
}

async function JobDetails({ params }: Pick<Props, "params">) {
  const data = await load(params);
  if (!data) notFound();
  const { lang, org, job, url } = data;
  const t = dict(lang);
  const salary = formatSalary(lang, job.salary_min, job.salary_max, job.salary_currency, job.salary_period);
  const applyHref = careersHref(lang, org.slug, `/jobs/${job.id}/apply`);
  const facts: [string, string | null][] = [
    [t.summary.location, job.location || null],
    [t.summary.workplace, t.workplace[job.workplace_type]],
    [t.summary.type, t.employment[job.employment_type]],
    [t.summary.salary, salary],
    [t.summary.closes, job.closes_at ? formatCareersDate(lang, job.closes_at) : null],
    [t.summary.posted, job.published_at ? formatCareersDate(lang, job.published_at) : null],
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jobPostingJsonLd(job, org, url)) }} />
      <section className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
          <Link href={careersHref(lang, org.slug)} className="inline-flex min-h-11 items-center rounded-md px-1 text-sm text-zinc-600 outline-offset-2 hover:text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand dark:text-zinc-400">{t.job.allJobs(org.name)}</Link>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{job.title}</h1>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">{org.name} · {job.location}</p>
          <ul className="mt-4 flex flex-wrap gap-2 text-sm">
            <li className="rounded-full bg-brand-soft px-3 py-1 text-brand-ink dark:bg-teal-950 dark:text-teal-200">{t.employment[job.employment_type]}</li>
            <li className="rounded-full bg-zinc-100 px-3 py-1 dark:bg-zinc-800">{t.workplace[job.workplace_type]}</li>
            {salary && <li className="rounded-full bg-zinc-100 px-3 py-1 font-medium tabular-nums dark:bg-zinc-800">{salary}</li>}
          </ul>
          <div className="mt-6 lg:hidden"><Apply href={applyHref} label={t.job.apply} /></div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 lg:grid-cols-[1fr_300px]">
        <article className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-zinc-200 sm:p-8 dark:bg-zinc-900 dark:ring-zinc-800">
          <JobDescription text={job.description} className="max-w-prose" />
        </article>
        <aside aria-labelledby="summary" className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
            <h2 id="summary" className="font-semibold">{t.summary.heading}</h2>
            <dl className="mt-4 space-y-3 text-sm">
              {facts.filter(([, v]) => v).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-zinc-600 dark:text-zinc-400">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6"><Apply href={applyHref} label={t.job.apply} /></div>
          </div>
        </aside>
      </div>
    </>
  );
}
