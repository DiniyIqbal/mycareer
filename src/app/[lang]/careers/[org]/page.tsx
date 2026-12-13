import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { publicEnv } from "@/lib/env";
import { careersHref, dict, formatCareersDate, formatSalary, isLang, type Lang } from "@/lib/i18n/careers";
import { getOrganisationBySlug, listPublishedJobs } from "@/lib/jobs/queries";
import { EMPLOYMENT_TYPE_LABEL } from "@/lib/jobs/types";
import { CareersSkeleton } from "@/components/ui/states";
import { LangScope } from "@/app/[lang]/lang-scope";

type Props = PageProps<"/[lang]/careers/[org]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { org: slug, lang } = await props.params;
  if (!isLang(lang)) return {};
  const org = await getOrganisationBySlug(slug);
  if (!org) return {};
  const t = dict(lang);
  const site = publicEnv.siteUrl();
  return {
    title: t.meta.careers(org.name),
    description: t.meta.careersDesc(org.name),
    alternates: {
      canonical: `${site}${careersHref(lang, org.slug)}`,
      languages: { en: `${site}${careersHref("en", org.slug)}`, ms: `${site}${careersHref("ms", org.slug)}` },
    },
  };
}

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

/** Only link to http(s) addresses; anything else (javascript:, typos) is dropped. */
function safeWebsite(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

const label = "mb-1 block text-xs font-medium text-ink";
const field = "min-h-11 w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand dark:border-zinc-700";

export default function CareersPage(props: Props) {
  return (
    <main>
      <Suspense fallback={<CareersSkeleton />}>
        <LangScope params={props.params}><Careers {...props} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Careers(props: Props) {
  const { org: slug, lang: raw } = await props.params;
  if (!isLang(raw)) notFound();
  const lang: Lang = raw;
  const t = dict(lang);
  const search = await props.searchParams;
  const org = await getOrganisationBySlug(slug);
  if (!org) notFound();

  const type = first(search.type);
  const filters = {
    q: first(search.q),
    location: first(search.location),
    type: type && type in EMPLOYMENT_TYPE_LABEL ? type : undefined,
  };
  const jobs = await listPublishedJobs(org.id, filters);

  const hasFilters = !!(filters.q || filters.location || filters.type);
  const website = safeWebsite(org.website);

  return (
    <>
      <section className="border-b border-line bg-surface">
        {/* Compact on phones so the first jobs show on the first screen. */}
        <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6 sm:pb-10 sm:pt-12">
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-balance sm:text-4xl">{t.home.heading(org.name)}</h1>
          <p className="mt-3 hidden max-w-2xl leading-relaxed text-ink-muted sm:block">{t.home.sub}</p>
          {website && (
            <a href={website} rel="noopener"
              className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-brand underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand sm:mt-3 dark:text-accent">
              {t.home.website(org.name)}
              <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 13 13 7M8 7h5v5" /></svg>
            </a>
          )}

          <form role="search" className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-canvas p-2 ring-1 ring-line sm:mt-8 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:gap-3 sm:p-3">
            <div className="col-span-2 sm:col-span-1">
              <label className={label} htmlFor="q">{t.list.title}</label>
              <input id="q" name="q" type="search" enterKeyHint="search" defaultValue={filters.q} placeholder={t.list.titleHint} className={field} />
            </div>
            <div>
              <label className={label} htmlFor="location">{t.list.location}</label>
              <input id="location" name="location" defaultValue={filters.location} placeholder={t.list.locationHint} autoComplete="address-level2" className={field} />
            </div>
            <div>
              <label className={label} htmlFor="type">{t.list.type}</label>
              <select id="type" name="type" defaultValue={filters.type ?? ""} className={field}>
                <option value="">{t.list.allTypes}</option>
                {Object.entries(t.employment).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </div>
            <button className="col-span-2 min-h-11 cursor-pointer self-end rounded-lg bg-brand px-5 py-2 font-medium text-white outline-offset-2 transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-brand sm:col-span-1">{t.list.search}</button>
          </form>
        </div>
      </section>

      <section aria-labelledby="open-jobs" className="mx-auto w-full max-w-5xl px-4 py-6 sm:py-10">
        <div className={jobs.length === 0 ? "sr-only" : "mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"}>
          <h2 id="open-jobs" className="text-sm font-medium text-ink-muted">
            {hasFilters ? t.list.matches(jobs.length) : t.home.open(jobs.length)}
          </h2>
          {hasFilters && jobs.length > 0 && (
            <Link href={careersHref(lang, org.slug)}
              className="inline-flex min-h-11 items-center rounded-lg text-sm font-medium text-brand underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand dark:text-accent">
              {t.list.clear}
            </Link>
          )}
        </div>
        {jobs.length === 0 ? (
          <div className="rounded-xl bg-surface p-8 text-center text-ink-muted ring-1 ring-line">
            {hasFilters ? (
              // No results: the search matched nothing; offer the full list.
              <>
                <p>{t.list.none}</p>
                <Link href={careersHref(lang, org.slug)}
                  className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
                  {t.list.clear}
                </Link>
              </>
            ) : (
              // Empty: the organisation has nothing published right now.
              <>
                <svg aria-hidden viewBox="0 0 24 24" className="mx-auto size-8 text-brand dark:text-accent" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 7h16a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Z" />
                </svg>
                <p className="mt-3 font-medium text-ink">{t.home.noJobs(org.name)}</p>
                <p className="mt-1 text-sm">{t.home.noJobsHint}</p>
                <Link href={careersHref(lang, org.slug, "/my")}
                  className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
                  {t.home.checkApplications}
                </Link>
              </>
            )}
          </div>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2">
            {jobs.map((job) => {
              const salary = formatSalary(lang, job.salary_min, job.salary_max, job.salary_currency, job.salary_period);
              return (
                <li key={job.id}>
                  <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)}
                    className="group flex h-full flex-col rounded-xl bg-surface p-5 shadow-sm ring-1 ring-line outline-offset-2 transition hover:shadow-md hover:ring-brand focus-visible:outline-2 focus-visible:outline-brand sm:p-6 dark:shadow-none dark:hover:shadow-none dark:hover:ring-accent">
                    <h3 className="text-lg font-semibold leading-snug break-words group-hover:text-brand dark:group-hover:text-accent">{job.title}</h3>
                    <p className="mt-1 text-sm text-ink-muted">{job.location}</p>
                    <ul className="mt-3 flex flex-wrap gap-2 text-xs">
                      <li className="rounded-full bg-surface-muted px-2.5 py-1">{t.employment[job.employment_type]}</li>
                      <li className="rounded-full bg-surface-muted px-2.5 py-1">{t.workplace[job.workplace_type]}</li>
                    </ul>
                    {salary && <p className="mt-3 font-medium tabular-nums text-ink">{salary}</p>}
                    <div className="mt-auto flex items-end justify-between gap-3 pt-4 text-sm">
                      <span className="text-ink-muted">{job.closes_at ? t.home.applyBy(formatCareersDate(lang, job.closes_at)) : ""}</span>
                      <span className="font-medium text-brand dark:text-accent">{t.home.view} <span aria-hidden>→</span></span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
