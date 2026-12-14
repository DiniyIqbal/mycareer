import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { LangScope } from "@/app/[lang]/lang-scope";
import { JobDescription } from "@/components/job-description";
import { JobDetailSkeleton } from "@/components/ui/states";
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
      <Suspense fallback={<JobDetailSkeleton />}>
        <LangScope params={props.params}><JobDetails params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

const applyBase = "inline-flex min-h-12 w-full items-center justify-center rounded-lg px-6 py-3 text-center font-semibold outline-offset-2 transition-colors focus-visible:outline-2";
const applyClass = `${applyBase} bg-brand text-white hover:bg-brand-strong focus-visible:outline-brand`;
/** On the teal band the button turns white so it does not disappear into it. */
const applyOnBand = `${applyBase} bg-white text-brand-ink hover:bg-brand-soft focus-visible:outline-band-ink`;

type ApplyProps = { href: string; label: string; closesAt: string | null; closed: { text: string; hint: string; link: string; href: string }; onBand?: boolean };

/**
 * The Apply button, or a closed notice once the closing date has passed (the
 * list already hides closed jobs; old shared links still land here). The page
 * stays cached; only this block is checked against the current time.
 */
function Apply(props: ApplyProps) {
  const fallback = <ApplyLinkFallback href={props.href} className={props.onBand ? applyOnBand : applyClass} label={props.label} />;
  return (
    <Suspense fallback={fallback}>
      <ApplyOrClosed {...props} />
    </Suspense>
  );
}

/** Same rule as the job list and the submit action: closed once the closing time has passed. */
function hasClosed(closesAt: string | null) {
  return !!closesAt && Date.parse(closesAt) <= Date.now();
}

async function ApplyOrClosed({ href, label, closesAt, closed, onBand }: ApplyProps) {
  const className = onBand ? applyOnBand : applyClass;
  await io(); // read the time per request, outside the cached shell
  if (hasClosed(closesAt)) {
    return (
      <div className="rounded-lg bg-surface-muted p-4 text-sm text-ink">
        <p className="font-medium text-ink">{closed.text}</p>
        <p className="mt-1 text-ink-muted">{closed.hint}</p>
        <Link href={closed.href}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-line bg-surface px-4 font-medium text-ink outline-offset-2 transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
          {closed.link}
        </Link>
      </div>
    );
  }
  return (
    <Suspense fallback={<ApplyLinkFallback href={href} className={className} label={label} />}>
      <ApplyLink href={href} className={className} label={label} />
    </Suspense>
  );
}

async function JobDetails({ params }: Pick<Props, "params">) {
  const data = await load(params);
  if (!data) notFound();
  const { lang, org, job, url } = data;
  const t = dict(lang);
  const salary = formatSalary(lang, job.salary_min, job.salary_max, job.salary_currency, job.salary_period);
  const home = careersHref(lang, org.slug);
  const apply: ApplyProps = {
    href: careersHref(lang, org.slug, `/jobs/${job.id}/apply`),
    label: t.job.apply(job.title),
    closesAt: job.closes_at,
    closed: {
      text: t.job.closed(job.closes_at ? formatCareersDate(lang, job.closes_at) : ""),
      hint: t.job.closedHint,
      link: t.job.seeOpen,
      href: home,
    },
  };
  // Location, job type, workplace and salary are shown once, at the top.
  // The dates are the only facts the summary adds.
  const dates = ([
    [t.summary.closes, job.closes_at ? formatCareersDate(lang, job.closes_at) : null],
    [t.summary.posted, job.published_at ? formatCareersDate(lang, job.published_at) : null],
  ] as const).filter((d): d is readonly [string, string] => !!d[1]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jobPostingJsonLd(job, org, url)) }} />
      <section className="bg-band text-band-ink">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
          <Link href={home} className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-band-ink">
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 10H4m5-5-5 5 5 5" /></svg>
            {t.job.allJobs(org.name)}
          </Link>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight text-balance break-words sm:text-4xl">{job.title}</h1>
          <p className="mt-2">{[org.name, job.location].filter(Boolean).join(" · ")}</p>
          <ul className="mt-4 flex flex-wrap gap-2 text-sm">
            <li className="rounded-full bg-brand-bright px-3 py-1 font-medium text-ink">{t.employment[job.employment_type]}</li>
            <li className="rounded-full bg-white px-3 py-1 text-brand-ink">{t.workplace[job.workplace_type]}</li>
            {salary && <li className="rounded-full bg-white px-3 py-1 font-medium tabular-nums text-brand-ink">{salary}</li>}
          </ul>
          {/* Phones: the dates sit with the Apply button here, before the long description. */}
          {dates.length > 0 && (
            <p className="mt-4 text-sm lg:hidden">{dates.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
          )}
          <div className="mt-4 lg:hidden"><Apply {...apply} onBand /></div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 lg:grid-cols-[1fr_300px]">
        <article aria-labelledby="description" className="rounded-xl bg-surface p-6 shadow-sm ring-1 ring-line sm:p-8 dark:shadow-none">
          <h2 id="description" className="sr-only">{t.job.description}</h2>
          <JobDescription text={job.description} className="max-w-prose" />
        </article>
        {/* Desktop: a sticky summary card. Phones: just the second Apply button after the description. */}
        <aside aria-labelledby="summary" className="lg:sticky lg:top-24 lg:self-start">
          <div className="lg:rounded-xl lg:bg-surface lg:p-6 lg:shadow-sm lg:ring-1 lg:ring-line lg:dark:shadow-none">
            <h2 id="summary" className="hidden font-semibold lg:block">{t.summary.heading}</h2>
            {dates.length > 0 && (
              <dl className="mt-4 hidden space-y-3 text-sm lg:block">
                {dates.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-ink-muted">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="lg:mt-6"><Apply {...apply} /></div>
          </div>
        </aside>
      </div>
    </>
  );
}
