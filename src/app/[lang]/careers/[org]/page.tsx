import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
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

const label = "mb-1.5 block text-sm font-medium text-ink";
const field = "min-h-12 w-full rounded-xl border border-line bg-surface-muted px-4 text-base text-ink placeholder:text-ink-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand sm:text-sm";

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
  await connection(); // "Closes in 3 days" is worked out at request time
  const org = await getOrganisationBySlug(slug);
  if (!org) notFound();

  const type = first(search.type);
  const filters = {
    q: first(search.q),
    location: first(search.location),
    type: type && type in EMPLOYMENT_TYPE_LABEL ? type : undefined,
  };
  const hasFilters = !!(filters.q || filters.location || filters.type);
  // Unfiltered list (cached) for the honest numbers in the hero and the type chips.
  const [jobs, allJobs] = await Promise.all([
    listPublishedJobs(org.id, filters),
    hasFilters ? listPublishedJobs(org.id, {}) : null,
  ]);
  const everyJob = allJobs ?? jobs;
  const locations = new Set(everyJob.map((j) => j.location?.trim()).filter(Boolean)).size;
  const typeCounts = new Map<string, number>();
  for (const j of everyJob) typeCounts.set(j.employment_type, (typeCounts.get(j.employment_type) ?? 0) + 1);
  const website = safeWebsite(org.website);
  const typeHref = (value?: string) => {
    const sp = new URLSearchParams();
    if (filters.q) sp.set("q", filters.q);
    if (filters.location) sp.set("location", filters.location);
    if (value) sp.set("type", value);
    const qs = sp.toString();
    return careersHref(lang, org.slug) + (qs ? `?${qs}` : "");
  };
  const nf = (n: number) => n.toLocaleString(lang === "ms" ? "ms-MY" : "en-MY");

  return (
    <>
      <section className="bg-band text-band-ink">
        {/* Teal band continuing the header. Compact on phones so the first jobs show on the first screen. */}
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 pt-6 sm:px-6 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
          <div>
            <p translate="no" className="font-mono text-xs uppercase tracking-[0.14em] text-band-ink/85">{org.name}</p>
            <h1 className="mt-3 text-[28px] font-medium leading-[1.1] tracking-tight text-balance sm:text-5xl">{t.home.heading(org.name)}</h1>
            <p className="mt-4 hidden max-w-2xl text-lg leading-relaxed sm:block">{t.home.sub}</p>
            {website && (
              <a href={website} rel="noopener"
                className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-full text-sm font-medium underline underline-offset-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-band-ink sm:mt-3">
                {t.home.website(org.name)}
                <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 13 13 7M8 7h5v5" /></svg>
              </a>
            )}
          </div>
          {everyJob.length > 0 && (
            <dl className="hidden self-end border-l border-band-line pl-8 lg:block">
              <div className="flex items-baseline justify-between gap-4 border-b border-band-line pb-4">
                <dt>{t.home.openJobs}</dt>
                <dd className="text-5xl font-light tabular-nums">{nf(everyJob.length)}</dd>
              </div>
              {locations > 0 && (
                <div className="flex items-baseline justify-between gap-4 pt-4">
                  <dt>{t.home.locations(locations)}</dt>
                  <dd className="text-5xl font-light tabular-nums">{nf(locations)}</dd>
                </div>
              )}
            </dl>
          )}
        </div>

        {/* The white search panel grows out of the band like a tab. */}
        <div className="mx-auto mt-6 w-full max-w-6xl px-4 sm:mt-10 sm:px-6">
          <form role="search" className="grid grid-cols-2 gap-3 rounded-t-3xl bg-surface p-4 text-ink sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:gap-4 sm:p-6">
            <div className="col-span-2 sm:col-span-1">
              <label className={label} htmlFor="q">{t.list.title}</label>
              <div className="relative">
                <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 3.5 3.5" /></svg>
                <input id="q" name="q" type="search" enterKeyHint="search" defaultValue={filters.q} placeholder={t.list.titleHint} className={`${field} pl-11`} />
              </div>
            </div>
            <div>
              <label className={label} htmlFor="location">{t.list.location}</label>
              <input id="location" name="location" defaultValue={filters.location} placeholder={t.list.locationHint} autoComplete="address-level2" className={field} />
            </div>
            <div>
              <label className={label} htmlFor="type">{t.list.type}</label>
              <select id="type" name="type" defaultValue={filters.type ?? ""} className={`${field} cursor-pointer`}>
                <option value="">{t.list.allTypes}</option>
                {Object.entries(t.employment).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </div>
            <button className="col-span-2 min-h-12 cursor-pointer self-end rounded-full bg-brand px-6 font-medium text-white outline-offset-2 transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-brand sm:col-span-1">{t.list.search}</button>
          </form>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 pb-12 pt-4 sm:px-6 sm:pt-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <section aria-labelledby="open-jobs" className="min-w-0">
          <div className={jobs.length === 0 && !hasFilters ? "sr-only" : "flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line pb-4"}>
            <h2 id="open-jobs" className="text-xl font-medium tracking-tight">
              {hasFilters ? t.list.matches(jobs.length) : t.home.open(jobs.length)}
            </h2>
            {typeCounts.size > 1 && (
              <nav aria-label={t.list.type} className="flex flex-wrap gap-2">
                <TypeChip href={typeHref()} active={!filters.type} label={t.home.all} count={everyJob.length} />
                {[...typeCounts].map(([value, n]) => (
                  <TypeChip key={value} href={typeHref(value)} active={filters.type === value}
                    label={t.employment[value as keyof typeof t.employment] ?? value} count={n} />
                ))}
              </nav>
            )}
            {hasFilters && (
              <Link href={careersHref(lang, org.slug)}
                className="inline-flex min-h-11 items-center rounded-full text-sm font-medium text-brand underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand dark:text-accent">
                {t.list.clear}
              </Link>
            )}
          </div>
          {jobs.length === 0 ? (
            <div className="mt-6 rounded-3xl border border-dashed border-line bg-surface-muted/40 p-8 text-center text-ink-muted">
              {hasFilters ? (
                // No results: the search matched nothing; offer the full list.
                <>
                  <p>{t.list.none}</p>
                  <Link href={careersHref(lang, org.slug)} className={secondaryBtn}>{t.list.clear}</Link>
                </>
              ) : (
                // Empty: the organisation has nothing published right now.
                <>
                  <svg aria-hidden viewBox="0 0 24 24" className="mx-auto size-8 text-brand dark:text-accent" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 7h16a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Z" />
                  </svg>
                  <p className="mt-3 font-medium text-ink">{t.home.noJobs(org.name)}</p>
                  <p className="mt-1 text-sm">{t.home.noJobsHint}</p>
                  <Link href={careersHref(lang, org.slug, "/my")} className={secondaryBtn}>{t.home.checkApplications}</Link>
                </>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {jobs.map((job) => {
                const salary = formatSalary(lang, job.salary_min, job.salary_max, job.salary_currency, job.salary_period);
                const daysLeft = job.closes_at ? daysUntil(job.closes_at) : null;
                const soon = daysLeft !== null && daysLeft <= 7;
                return (
                  <li key={job.id} className="relative py-1.5">
                    <div className={`group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-2xl px-3 py-4 transition-colors hover:bg-surface-muted sm:px-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] ${soon ? "bg-surface-muted/60" : ""}`}>
                      <div className="min-w-0">
                        <h3 className="text-lg font-medium leading-snug break-words">
                          {/* The whole row is the link's hit area; the title is its accessible name. */}
                          <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)}
                            className="rounded-sm outline-offset-4 after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-2 focus-visible:outline-brand group-hover:text-brand dark:group-hover:text-accent">
                            {job.title}
                          </Link>
                        </h3>
                        <ul className="mt-2 flex flex-wrap gap-1.5 text-xs font-medium">
                          <li className="rounded-full bg-surface-muted px-2.5 py-1 group-hover:bg-surface">{t.employment[job.employment_type]}</li>
                          <li className="rounded-full bg-surface-muted px-2.5 py-1 group-hover:bg-surface">{t.workplace[job.workplace_type]}</li>
                        </ul>
                      </div>
                      <div className="col-span-2 row-start-2 flex flex-col gap-1 text-sm md:col-span-1 md:row-start-auto">
                        {job.location && (
                          <span className="flex items-center gap-1.5">
                            <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M10 17.5s5.5-4.8 5.5-9.5a5.5 5.5 0 0 0-11 0c0 4.7 5.5 9.5 5.5 9.5Z" /><circle cx="10" cy="8" r="2" /></svg>
                            {job.location}
                          </span>
                        )}
                        {salary && <span className="font-medium tabular-nums md:hidden">{salary}</span>}
                      </div>
                      <div className="col-span-2 row-start-3 text-sm md:col-span-1 md:row-start-auto">
                        {salary && <p className="hidden font-medium tabular-nums md:block">{salary}</p>}
                        {job.closes_at && (
                          <p className="mt-0.5 text-ink-muted">
                            {soon && <span className="font-medium text-amber-800 dark:text-amber-300">{t.home.closesIn(daysLeft!)} · </span>}
                            {t.home.applyBy(formatCareersDate(lang, job.closes_at))}
                          </p>
                        )}
                      </div>
                      <span aria-hidden className={`col-start-2 row-start-1 grid size-11 place-items-center rounded-full border transition-colors md:col-start-auto md:row-start-auto ${soon ? "border-brand bg-brand text-white" : "border-line bg-surface text-brand group-hover:border-brand dark:text-accent"}`}>
                        <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10h12m-5-5 5 5-5 5" /></svg>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="space-y-4 lg:pt-2">
          <section aria-labelledby="how-applying" className="rounded-3xl bg-surface-muted p-6">
            <h2 id="how-applying" className="text-lg font-medium">{t.home.howHeading}</h2>
            <ol className="mt-4 space-y-4">
              {t.home.steps.map(([title, body], i) => (
                <li key={title} className="flex gap-3">
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface text-xs font-medium tabular-nums">{i + 1}</span>
                  <div>
                    <p className="font-medium">{title}</p>
                    <p className="mt-0.5 text-sm text-ink-muted">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <Link href={careersHref(lang, org.slug, "/my")}
            className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-5 outline-offset-2 transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-brand">
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0 text-brand dark:text-accent" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="13" height="13" rx="2.5" /><path d="M7 8h6M7 11.5h4" /></svg>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t.home.alreadyApplied}</span>
              <span className="block text-sm text-ink-muted">{t.home.alreadyAppliedHint}</span>
            </span>
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10h12m-5-5 5 5-5 5" /></svg>
          </Link>
        </aside>
      </div>
    </>
  );
}

/** Whole days until a closing date (request time; this page renders on every request). */
function daysUntil(iso: string) {
  return Math.floor((Date.parse(iso) - Date.now()) / 86_400_000);
}

const secondaryBtn =
  "mt-4 inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand";

function TypeChip({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link href={href} aria-current={active ? "true" : undefined}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand aria-[current=true]:border-brand-soft aria-[current=true]:bg-brand-soft aria-[current=true]:text-brand-ink">
      {label} <span className="tabular-nums opacity-80">{count}</span>
    </Link>
  );
}
