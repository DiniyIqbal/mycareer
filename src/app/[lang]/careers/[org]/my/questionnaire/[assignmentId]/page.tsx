import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { careersHref, dateLocale, dict, isLang, type Lang } from "@/lib/i18n/careers";
import { getOrganisationBySlug } from "@/lib/jobs/queries";
import { loadOwnQuestionnaire } from "@/lib/portal/questionnaire";
import { getPortalSession } from "@/lib/portal/session";
import { questionText } from "@/lib/psychometrics/score";
import { LangScope } from "@/app/[lang]/lang-scope";
import { QuestionnaireForm } from "./questionnaire-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/[lang]/careers/[org]/my/questionnaire/[assignmentId]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { org: slug, lang } = await props.params;
  if (!isLang(lang)) return {};
  const org = await getOrganisationBySlug(slug);
  return org ? { title: dict(lang).psy.metaTitle(dict(lang).psy.cardHeading, org.name), robots: { index: false } } : {};
}

export default function QuestionnairePage(props: Props) {
  return (
    <main>
      <Suspense fallback={<Skeleton />}>
        <LangScope params={props.params}><Questionnaire params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Questionnaire({ params }: Pick<Props, "params">) {
  const { org: slug, lang: raw, assignmentId } = await params;
  if (!isLang(raw) || !UUID.test(assignmentId)) notFound();
  const lang: Lang = raw;
  const t = dict(lang);
  const org = await getOrganisationBySlug(slug);
  if (!org) notFound();
  const session = await getPortalSession(org.slug);
  // Signed out (or the session ended): sign in first; the email link brings them back to My applications.
  if (!session) redirect(careersHref(lang, org.slug, "/my"));

  const q = await loadOwnQuestionnaire(session.orgId, session.email, assignmentId);
  const back = (
    <Link href={careersHref(lang, org.slug, "/my")}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full font-medium text-band-ink underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-band-ink">
      <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5 7 10l5 5" /></svg>
      {t.psy.back}
    </Link>
  );
  if (!q) {
    return (
      <>
        <Band>{back}<h1 className={`${h1} mt-3`}>{t.psy.cardHeading}</h1></Band>
        <div className={body}><p className="rounded-3xl border border-line bg-surface p-6 shadow-card">{t.psy.errClosed}</p></div>
      </>
    );
  }

  const fmt = new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
  const name = lang === "ms" && q.snapshot.name_ms ? q.snapshot.name_ms : q.snapshot.name;
  const intro = lang === "ms" && q.snapshot.intro_ms ? q.snapshot.intro_ms : q.snapshot.intro_en;

  return (
    <>
      <Band>
        {back}
        <h1 className={`${h1} mt-3`}>{name}</h1>
        <p className="mt-2">{t.psy.forJob(q.jobTitle)}</p>
      </Band>
      <div className={body}>
        {q.status === "submitted" ? (
          <section aria-labelledby="done" className="rounded-3xl border border-line bg-surface p-6 shadow-card">
            <h2 id="done" className="text-xl font-medium tracking-tight">{t.psy.doneHeading}</h2>
            <p className="mt-2 text-ink-muted">{t.psy.submittedOn(fmt.format(new Date(q.submittedAt!)))} {t.psy.doneBody(org.name)}</p>
          </section>
        ) : !q.editable ? (
          <p role="status" className="rounded-3xl border border-amber-200 bg-amber-100 p-5 text-amber-900">{t.psy.overdue}</p>
        ) : (
          <>
            {intro && <p className="whitespace-pre-line text-lg leading-relaxed">{intro}</p>}
            <p className={`${intro ? "mt-3" : ""} leading-relaxed text-ink-muted`}>{t.psy.howTo}</p>
            <p className="mt-3 font-medium">{t.psy.due(fmt.format(new Date(q.dueAt)))}</p>
            <QuestionnaireForm
              lang={lang}
              orgSlug={org.slug}
              orgName={org.name}
              assignmentId={q.id}
              backHref={careersHref(lang, org.slug, "/my")}
              statements={q.snapshot.questions.map((x) => ({ id: x.id, text: questionText(x, lang) }))}
              initial={q.answers}
            />
          </>
        )}
        <p className="mt-8 text-sm text-ink-muted">{t.psy.privacy}</p>
      </div>
    </>
  );
}

const h1 = "text-[28px] font-medium leading-tight tracking-tight text-balance sm:text-4xl";
const body = "mx-auto w-full max-w-2xl px-4 pb-14 pt-8 sm:px-6 sm:pt-10";

function Band({ children }: { children: React.ReactNode }) {
  return (
    <section className="bg-band text-band-ink">
      <div className="mx-auto w-full max-w-2xl px-4 pb-8 pt-4 sm:px-6 sm:pb-10 sm:pt-6">{children}</div>
    </section>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse">
      <span className="sr-only">…</span>
      <div className="bg-band"><div className="mx-auto max-w-2xl space-y-3 px-4 pb-10 pt-10 sm:px-6"><div className="h-8 w-64 rounded-full bg-white/25" /><div className="h-4 w-72 max-w-full rounded-full bg-white/25" /></div></div>
      <div className={body}><div className="space-y-4"><div className="h-40 rounded-3xl bg-surface-muted" /><div className="h-40 rounded-3xl bg-surface-muted" /></div></div>
    </div>
  );
}
