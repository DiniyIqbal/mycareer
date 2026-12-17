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

const applyBase = "inline-flex min-h-12 w-full items-center justify-center rounded-full px-6 py-3 text-center font-semibold outline-offset-2 transition-colors focus-visible:outline-2";
const applyClass = `${applyBase} bg-brand text-white hover:bg-brand-strong focus-visible:outline-brand`;
/** On the teal band the button turns white so it does not disappear into it. */
const applyOnBand = `${applyBase} bg-white text-brand-ink hover:bg-brand-soft focus-visible:outline-band-ink`;

type ApplyProps = { href: string; label: string; closesAt: string | null; closed: { text: string; hint: string; link: string; href: string }; closesIn: (days: number) => string; closesOn: string; onBand?: boolean };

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

/** Whole days left before the closing time, or null when there is no closing date. */
function daysLeft(closesAt: string | null) {
  return closesAt ? Math.floor((Date.parse(closesAt) - Date.now()) / 86_400_000) : null;
}

async function ApplyOrClosed({ href, label, closesAt, closed, closesIn, closesOn, onBand }: ApplyProps) {
  const className = onBand ? applyOnBand : applyClass;
  await io(); // read the time per request, outside the cached shell
  if (hasClosed(closesAt)) {
    return (
      <div className="rounded-2xl bg-surface-muted p-4 text-sm text-ink">
        <p className="font-medium text-ink">{closed.text}</p>
        <p className="mt-1 text-ink-muted">{closed.hint}</p>
        <Link href={closed.href}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line bg-surface px-4 font-medium text-ink outline-offset-2 transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
          {closed.link}
        </Link>
      </div>
    );
  }
  const days = daysLeft(closesAt);
  return (
    <>
      {/* Urgency in words and colour, never colour alone. */}
      {days !== null && days <= 7 && (
        <p className={`mb-3 flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium ${onBand ? "bg-band-strong" : "bg-amber-100 text-amber-900"}`}>
          <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="10" cy="10" r="7.5" /><path d="M10 6v4l2.5 1.5" /></svg>
          {closesIn(days)} · {closesOn}
        </p>
      )}
      <Suspense fallback={<ApplyLinkFallback href={href} className={className} label={label} />}>
        <ApplyLink href={href} className={className} label={label} />
      </Suspense>
    </>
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
    closesIn: t.home.closesIn,
    closesOn: job.closes_at ? formatCareersDate(lang, job.closes_at) : "",
  };
  // Salary, type, workplace and deadline are shown once, in the spec strip at the top.
  const specs = ([
    [t.job.salary, salary],
    [t.list.type, t.employment[job.employment_type]],
    [t.job.workplace, t.workplace[job.workplace_type]],
    [t.summary.closes, job.closes_at ? formatCareersDate(lang, job.closes_at) : null],
  ] as const).filter((d): d is readonly [string, string] => !!d[1]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jobPostingJsonLd(job, org, url)) }} />
      <section className="bg-band text-band-ink">
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-6 sm:px-6 sm:pb-12 sm:pt-8 lg:pr-[25rem]">
          <Link href={home} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-band-ink">
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 10H4m5-5-5 5 5 5" /></svg>
            {t.job.allJobs(org.name)}
          </Link>
          <h1 className="mt-3 text-[32px] font-medium leading-[1.1] tracking-tight text-balance break-words sm:text-5xl">{job.title}</h1>
          <p className="mt-3 text-lg">{[org.name, job.location].filter(Boolean).join(" · ")}</p>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-band-line pt-5 sm:flex sm:flex-wrap sm:gap-0">
            {specs.map(([k, v]) => (
              <div key={k} className="first:col-span-2 sm:border-l sm:border-band-line sm:px-6 sm:first:border-l-0 sm:first:pl-0">
                <dt className="text-sm text-band-ink/85">{k}</dt>
                <dd className="mt-0.5 text-lg font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {/* Phones: Apply sits here, before the long description. */}
          <div className="mt-6 lg:hidden"><Apply {...apply} onBand /></div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-14 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        <article aria-labelledby="description" className="min-w-0 text-[17px] leading-relaxed">
          <h2 id="description" className="sr-only">{t.job.description}</h2>
          <JobDescription text={job.description} className="max-w-prose" />
        </article>
        {/* Desktop: the apply panel lifts over the teal edge, then stays in view just below the
            sticky header, never under it. On a short window it scrolls inside itself rather
            than running under the header. Phones: a second Apply after the description. */}
        <aside aria-labelledby="apply-heading"
          className="lg:sticky lg:top-[calc(var(--careers-header-h)+1.5rem)] lg:-mt-56 lg:self-start">
          <div className="lg:max-h-[calc(100dvh-var(--careers-header-h)-9rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-3xl lg:bg-surface lg:p-7 lg:shadow-pop">
            <h2 id="apply-heading" className="text-xl font-medium tracking-tight">{t.job.applyHeading}</h2>
            <p className="mt-1.5 text-sm text-ink-muted">{t.job.applyLead}</p>
            <div className="mt-5"><Apply {...apply} /></div>
            <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm text-ink-muted">
              {t.job.reassure.map((line) => (
                <li key={line} className="flex gap-2.5">
                  <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-4 shrink-0 text-brand dark:text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                  {line}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </>
  );
}
