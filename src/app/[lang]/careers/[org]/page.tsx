import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { publicEnv } from "@/lib/env";
import { careersHref, dict, isLang, type Lang } from "@/lib/i18n/careers";
import { getOrganisationBySlug, listPublishedJobs } from "@/lib/jobs/queries";
import { EMPLOYMENT_TYPE_LABEL } from "@/lib/jobs/types";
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

const field = "rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

export default function CareersPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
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

  return (
    <>
      <header className="mb-8">
        <p className="text-sm text-zinc-500">{t.list.kicker}</p>
        <h1 className="text-3xl font-semibold tracking-tight">{t.list.heading(org.name)}</h1>
      </header>

      <form className="mb-8 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]" role="search">
        <label className="sr-only" htmlFor="q">{t.list.title}</label>
        <input id="q" name="q" defaultValue={filters.q} placeholder={t.list.title} className={field} />
        <label className="sr-only" htmlFor="location">{t.list.location}</label>
        <input id="location" name="location" defaultValue={filters.location} placeholder={t.list.location} className={field} />
        <label className="sr-only" htmlFor="type">{t.list.type}</label>
        <select id="type" name="type" defaultValue={filters.type ?? ""} className={field}>
          <option value="">{t.list.allTypes}</option>
          {Object.entries(t.employment).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <button className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white dark:bg-white dark:text-zinc-900">
          {t.list.search}
        </button>
      </form>

      {jobs.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">{t.list.none}</p>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {jobs.map((job) => (
            <li key={job.id}>
              <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)}
                className="block py-4 hover:bg-zinc-50 focus-visible:outline-2 dark:hover:bg-zinc-900">
                <h2 className="font-medium">{job.title}</h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {[job.location, t.workplace[job.workplace_type], t.employment[job.employment_type]].filter(Boolean).join(" · ")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
