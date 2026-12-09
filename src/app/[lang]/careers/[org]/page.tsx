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

const field = "min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand dark:border-zinc-700 dark:bg-zinc-900";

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

  return (
    <>
      <section className="border-b border-teal-100 bg-gradient-to-b from-brand-soft to-white dark:border-teal-950 dark:from-teal-950/40 dark:to-zinc-950">
        <div className="mx-auto w-full max-w-5xl px-4 pb-10 pt-12 sm:pt-16">
          <p className="text-sm font-semibold uppercase tracking-wide text-brand dark:text-teal-400">{t.list.kicker}</p>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{t.home.heading(org.name)}</h1>
          <p className="mt-3 max-w-2xl leading-relaxed text-zinc-600 dark:text-zinc-400">{t.home.sub}</p>

          <form role="search" className="mt-8 grid gap-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-zinc-200 sm:grid-cols-[1.4fr_1fr_1fr_auto] dark:bg-zinc-900 dark:ring-zinc-800">
            <label className="sr-only" htmlFor="q">{t.list.title}</label>
            <input id="q" name="q" defaultValue={filters.q} placeholder={t.list.title} className={field} />
            <label className="sr-only" htmlFor="location">{t.list.location}</label>
            <input id="location" name="location" defaultValue={filters.location} placeholder={t.list.location} className={field} />
            <label className="sr-only" htmlFor="type">{t.list.type}</label>
            <select id="type" name="type" defaultValue={filters.type ?? ""} className={field}>
              <option value="">{t.list.allTypes}</option>
              {Object.entries(t.employment).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button className="min-h-11 cursor-pointer rounded-lg bg-brand px-5 py-2 font-medium text-white outline-offset-2 transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-brand">{t.list.search}</button>
          </form>
        </div>
      </section>

      <section aria-labelledby="open-jobs" className="mx-auto w-full max-w-5xl px-4 py-10">
        <h2 id="open-jobs" className="mb-4 text-sm font-medium text-zinc-600 dark:text-zinc-400">{t.home.open(jobs.length)}</h2>
        {jobs.length === 0 ? (
          <div className="rounded-xl bg-white p-8 text-center text-zinc-600 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:ring-zinc-800">
            <p>{t.list.none}</p>
            {hasFilters && (
              <Link href={careersHref(lang, org.slug)}
                className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium text-zinc-900 outline-offset-2 transition-colors hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-brand dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800">
                {t.job.allJobs(org.name)}
              </Link>
            )}
          </div>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2">
            {jobs.map((job) => {
              const salary = formatSalary(lang, job.salary_min, job.salary_max, job.salary_currency, job.salary_period);
              return (
                <li key={job.id}>
                  <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)}
                    className="group flex h-full flex-col rounded-xl bg-white p-5 shadow-sm ring-1 ring-zinc-200 outline-offset-2 transition hover:shadow-md hover:ring-brand focus-visible:outline-2 focus-visible:outline-brand sm:p-6 dark:bg-zinc-900 dark:ring-zinc-800">
                    <h3 className="text-lg font-semibold leading-snug group-hover:text-brand dark:group-hover:text-teal-400">{job.title}</h3>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{job.location}</p>
                    <ul className="mt-3 flex flex-wrap gap-2 text-xs">
                      <li className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">{t.employment[job.employment_type]}</li>
                      <li className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">{t.workplace[job.workplace_type]}</li>
                    </ul>
                    {salary && <p className="mt-3 font-medium tabular-nums text-zinc-900 dark:text-zinc-100">{salary}</p>}
                    <div className="mt-auto flex items-end justify-between gap-3 pt-4 text-sm">
                      <span className="text-zinc-600 dark:text-zinc-400">{job.closes_at ? t.home.applyBy(formatCareersDate(lang, job.closes_at)) : ""}</span>
                      <span className="font-medium text-brand dark:text-teal-400">{t.home.view} →</span>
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
