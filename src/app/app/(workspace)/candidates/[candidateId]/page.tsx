import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { StoredAnswer } from "@/lib/applications/validate";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate, formatDateTime } from "@/lib/dates";
import { memberName as displayName, type Mentionable } from "@/lib/notes/mentions";
import { cleanAnswers, progress, readSnapshot, SCALE_LABELS, shownStatus, traitScores } from "@/lib/psychometrics/score";
import { createClient } from "@/lib/supabase/server";
import { sourceLabel, StageBadge } from "../stage-badge";
import { Interviews, type InterviewView } from "./interviews";
import { Notes, type NoteView } from "./notes";
import { Questionnaire, type QuestionnaireView } from "./psychometric";
import { ResumeMatch, type MatchSummary } from "./resume-match";
import { StageSelect } from "./stage-select";
import { hasCriteria, readCriteria, scoreText } from "@/lib/resume/scores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/app/candidates/[candidateId]">;

type Application = {
  id: string;
  job_id: string;
  stage_id: string;
  source: string;
  answers: Record<string, StoredAnswer>;
  submitted_at: string;
  stage_changed_at: string;
  rejection_reason: string | null;
  resume_file_id: string | null;
  jobs: { title: string; status: string; keywords: unknown; requirements: unknown; psychometric_test_id: string | null } | null;
  pipeline_stages: { name: string; kind: string } | null;
  candidate_files: {
    id: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    scan_status: "pending" | "clean" | "infected" | "error";
  } | null;
};

export default function CandidatePage(props: Props) {
  return (
    <main>
      <Suspense fallback={<CandidateSkeleton />}>
        <Candidate params={props.params} />
      </Suspense>
    </main>
  );
}

async function Candidate({ params }: Pick<Props, "params">) {
  const { candidateId } = await params;
  if (!UUID.test(candidateId)) notFound();

  const m = await requireMembership();
  const supabase = await createClient();
  const tz = m.orgTimezone;

  const [candidateRes, appsRes, stagesRes, membersRes] = await Promise.all([
    supabase
      .from("candidates")
      .select("id, full_name, email, phone, timezone, locale, created_at")
      .eq("id", candidateId)
      .eq("org_id", m.orgId)
      .maybeSingle(),
    // RLS limits hiring managers to applications for jobs assigned to them.
    supabase
      .from("applications")
      .select(
        `id, job_id, stage_id, source, answers, submitted_at, stage_changed_at, rejection_reason, resume_file_id,
         jobs(title, status, keywords, requirements, psychometric_test_id), pipeline_stages(name, kind),
         candidate_files(id, original_name, mime_type, size_bytes, scan_status)`,
      )
      .eq("candidate_id", candidateId)
      .eq("org_id", m.orgId)
      .order("submitted_at", { ascending: false }),
    supabase.from("pipeline_stages").select("id, name, kind").eq("org_id", m.orgId).order("position"),
    supabase.from("members").select("user_id, full_name, email").eq("org_id", m.orgId),
  ]);
  for (const r of [candidateRes, appsRes, stagesRes, membersRes]) if (r.error) throw r.error;
  const candidate = candidateRes.data;
  if (!candidate) notFound(); // also covers candidates a hiring manager may not see

  // Retention (HR only): when this candidate's data will be deleted, if scheduled.
  let deleteAfter: string | null = null;
  if (isHr(m)) {
    const { data: schedule } = await supabase.rpc("candidate_retention_schedule", { p_org: m.orgId });
    deleteAfter = ((schedule ?? []) as { candidate_id: string; delete_after: string }[])
      .find((s) => s.candidate_id === candidateId)?.delete_after ?? null;
  }

  const apps = (appsRes.data ?? []) as unknown as Application[];
  const appIds = apps.map((a) => a.id);
  const fileIds = apps.map((a) => a.resume_file_id).filter((x): x is string => !!x);
  const [historyRes, messagesRes, consentRes, notesRes, textsRes, interviewsRes, psyRes, testsRes] = await Promise.all([
    supabase
      .from("stage_history")
      .select("id, application_id, from_stage_id, to_stage_id, changed_by, reason, changed_at")
      .in("application_id", appIds)
      .order("changed_at", { ascending: false }),
    supabase
      .from("messages")
      .select("id, application_id, subject, template_key, status, sent_at, send_after, created_at")
      .in("application_id", appIds)
      .order("created_at", { ascending: false }),
    // HR only (RLS); hiring managers get an empty list.
    supabase
      .from("consent_records")
      .select("id, application_id, purpose, given_at, withdrawn_at, consent_notices(version, locale)")
      .eq("candidate_id", candidateId),
    supabase
      .from("notes")
      .select("id, application_id, author_id, body, mentions, created_at, updated_at")
      .in("application_id", appIds)
      .order("created_at", { ascending: true }),
    // Resume text, with the same access rules as the file (RLS).
    supabase.from("resume_texts").select("file_id, status, body").in("file_id", fileIds),
    supabase.from("interviews").select("id, application_id, scheduled_at, mode, location, interviewer_id, status").in("application_id", appIds).order("scheduled_at", { ascending: false }),
    // Questionnaire answers: HR, and hiring managers for their assigned jobs (RLS).
    supabase.from("psychometric_assignments")
      .select("id, application_id, status, test_name, snapshot, answers, sent_at, due_at, submitted_at, waived_by, waived_at, waive_reason")
      .in("application_id", appIds),
    supabase.from("psychometric_tests").select("id, name, questions, archived_at").eq("org_id", m.orgId).order("name"),
  ]);
  for (const r of [historyRes, messagesRes, consentRes, notesRes, textsRes, interviewsRes, psyRes, testsRes]) if (r.error) throw r.error;
  const texts = new Map((textsRes.data ?? []).map((t) => [t.file_id, t]));
  const now = new Date();
  // Derived results only; the CV lines behind them load in the audited resume view.
  const matchSummary = (a: Application): MatchSummary => {
    const criteria = readCriteria(a.jobs ?? {});
    if (!hasCriteria(criteria)) return { state: "no-criteria" };
    if (!a.resume_file_id) return { state: "none" };
    const t = texts.get(a.resume_file_id);
    if (!t) return { state: "pending" };
    if (t.status !== "done") return { state: t.status as "empty" | "failed" };
    const { result, card } = scoreText(t.body, criteria, now);
    return {
      state: "done", overall: card!.overall, missingMustHaves: card!.missingMustHaves,
      // CV lines stay out of the page payload; they're only sent through the audited evidence view.
      parts: card!.parts.map((p) => ({ key: p.key, label: p.label, required: p.required, needed: p.needed, found: p.found, status: p.status, fraction: p.fraction })),
      matched: result?.matched.map((h) => ({ term: h.keyword.term, count: h.count })) ?? [],
      missing: result?.missing.map((k) => k.term) ?? [],
    };
  };

  const stageName = new Map((stagesRes.data ?? []).map((s) => [s.id, s.name]));
  const memberName = new Map((membersRes.data ?? []).map((x) => [x.user_id, displayName(x)]));
  const mentionable: Mentionable[] = (membersRes.data ?? []).map((x) => ({ id: x.user_id, name: displayName(x) }));
  const interviewViews = (appId: string): InterviewView[] =>
    byApp(interviewsRes.data, appId).map((i) => ({
      id: i.id, whenLabel: formatDateTime(i.scheduled_at, tz), mode: i.mode, location: i.location,
      interviewerName: i.interviewer_id ? memberName.get(i.interviewer_id) ?? "Former member" : null, status: i.status,
    }));
  const noteViews = (appId: string): NoteView[] =>
    byApp(notesRes.data, appId).map((n) => ({
      id: n.id,
      authorName: memberName.get(n.author_id) ?? "Former member",
      mine: n.author_id === m.userId,
      body: n.body,
      mentions: n.mentions ?? [],
      createdLabel: formatDateTime(n.created_at, tz),
      edited: Date.parse(n.updated_at) - Date.parse(n.created_at) > 1000,
    }));
  const byApp = <T extends { application_id: string | null }>(rows: T[] | null, id: string) =>
    (rows ?? []).filter((r) => r.application_id === id);

  const allTests = testsRes.data ?? [];
  const liveTests = allTests
    .filter((t) => !t.archived_at && Array.isArray(t.questions) && t.questions.length > 0)
    .map((t) => ({ id: t.id, name: t.name }));
  const jobTestOf = (a: Application) => {
    const t = allTests.find((x) => x.id === a.jobs?.psychometric_test_id);
    return t ? { id: t.id, name: t.name } : null;
  };
  const questionnaireView = (appId: string): QuestionnaireView | null => {
    const p = byApp(psyRes.data, appId)[0];
    if (!p) return null;
    const snap = readSnapshot(p.snapshot);
    const answers = cleanAnswers(snap.questions, p.answers);
    const { answered, total } = progress(snap.questions, answers);
    return {
      id: p.id,
      status: shownStatus(p.status, p.due_at, now.getTime()),
      testName: p.test_name,
      sentLabel: formatDate(p.sent_at, tz),
      dueLabel: formatDate(p.due_at, tz),
      submittedLabel: p.submitted_at ? formatDateTime(p.submitted_at, tz) : null,
      waived: p.status === "waived" && p.waived_at && p.waive_reason
        ? { by: (p.waived_by && memberName.get(p.waived_by)) || "Former member", when: formatDate(p.waived_at, tz), reason: p.waive_reason }
        : null,
      answered,
      total,
      // Results only once submitted: partial answers are the candidate's draft.
      traits: p.status === "submitted" ? traitScores(snap.questions, answers) : [],
      answers: p.status === "submitted"
        ? snap.questions.map((q) => ({ text: q.text_en, trait: q.trait, reverse: q.reverse, answer: answers[q.id] ? SCALE_LABELS.en[answers[q.id] - 1] : null }))
        : [],
    };
  };

  const stages = (stagesRes.data ?? []) as { id: string; name: string; kind: string }[];
  const flow = stages.filter((s) => s.kind !== "rejected" && s.kind !== "withdrawn");
  const latest = apps[0];
  const initials = candidate.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w: string) => w[0]?.toUpperCase()).join("");
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const time = (d: Date) => new Intl.DateTimeFormat("en-MY", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  const shortWhen = (iso: string) => {
    const d = new Date(iso);
    return ymd(d) === ymd(now) ? `today ${time(d)}` : `${new Intl.DateTimeFormat("en-MY", { timeZone: tz, day: "numeric", month: "short" }).format(d)}, ${time(d)}`;
  };
  const nextInterview = (appId: string) =>
    byApp(interviewsRes.data, appId).filter((i) => i.status === "scheduled" && Date.parse(i.scheduled_at) > now.getTime())
      .sort((x, y) => Date.parse(x.scheduled_at) - Date.parse(y.scheduled_at))[0];

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link href="/app/candidates" className="underline-offset-4 hover:text-ink hover:underline">Candidates</Link></li>
          <li aria-hidden>›</li>
          <li aria-current="page" className="text-ink">{candidate.full_name}</li>
        </ol>
      </nav>

      <header className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 gap-4 sm:gap-5">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-soft text-xl font-medium text-accent-ink sm:size-16">{initials}</span>
          <div className="min-w-0">
            <h1 className="text-[28px] font-medium leading-tight tracking-tight">{candidate.full_name}</h1>
            {latest && (
              <p className="mt-1 text-ink-muted">
                Applied for <Link href={`/app/jobs/${latest.job_id}`} className="font-medium text-ink underline underline-offset-4 hover:text-accent-strong">{latest.jobs?.title}</Link>
                {" · "}<span className="tabular-nums">{formatDateTime(latest.submitted_at, tz)}</span>
                {apps.length > 1 && ` · ${apps.length} applications`}
              </p>
            )}
            <ul aria-label="Contact" className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <li className="flex min-w-0 items-center gap-1.5">
                <Icon d="M4 6h16v12H4zM4 7l8 6 8-6" />
                <a href={`mailto:${candidate.email}`} className="break-all underline-offset-4 hover:underline">{candidate.email}</a>
              </li>
              {candidate.phone && (
                <li className="flex items-center gap-1.5">
                  <Icon d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z" />
                  <a href={`tel:${candidate.phone.replace(/[^\d+]/g, "")}`} className="tabular-nums underline-offset-4 hover:underline">{candidate.phone}</a>
                </li>
              )}
            </ul>
          </div>
        </div>
        {latest?.candidate_files && latest.candidate_files.scan_status !== "infected" && (
          // A plain link (not next/link): every open is a fresh, audited request.
          <a href={`/app/files/${latest.candidate_files.id}`} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} self-start`}>
            <Icon d="M7 3h7l5 5v13H7zM14 3v5h5" />
            Open CV<span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line text-sm lg:grid-cols-4">
        <Detail label="First applied">{formatDate(candidate.created_at, tz)}</Detail>
        <Detail label="Time zone">{candidate.timezone ? candidate.timezone.split("/").pop()!.replace(/_/g, " ") : "Unknown"}</Detail>
        {isHr(m) && <Detail label="Talent pool">{talentPool(consentRes.data, tz)}</Detail>}
        {isHr(m) && (
          <Detail label="Data deleted">
            {deleteAfter ? (
              <Link href="/app/settings/privacy" className="underline-offset-4 hover:underline">{formatDate(deleteAfter, tz)} (retention policy)</Link>
            ) : (
              <span className="text-ink-muted">Not while a job they applied to is open</span>
            )}
          </Detail>
        )}
      </dl>

      {apps.length === 0 && (
        <p className="mt-8 rounded-2xl border border-dashed border-line bg-surface-muted/40 px-5 py-7 text-center text-sm text-ink-muted">No applications you can view.</p>
      )}

      <div className="mt-10 space-y-14">
        {apps.map((a) => {
          const history = byApp(historyRes.data, a.id);
          const messages = byApp(messagesRes.data, a.id);
          const consent = byApp(consentRes.data, a.id);
          const answers = Object.values(a.answers ?? {});
          const kind = a.pipeline_stages?.kind ?? "";
          const closed = kind === "rejected" || kind === "withdrawn";
          const at = flow.findIndex((s) => s.id === a.stage_id);
          const upcoming = nextInterview(a.id);
          return (
            <section key={a.id} id={`application-${a.id}`} aria-labelledby={`title-${a.id}`} className="scroll-mt-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  <h2 id={`title-${a.id}`} className="text-xl font-medium tracking-tight">
                    <Link href={`/app/jobs/${a.job_id}`} className="underline-offset-4 hover:underline">{a.jobs?.title}</Link>
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                    Applied {formatDate(a.submitted_at, tz)} via {sourceLabel(a.source)}
                    {closed && a.pipeline_stages && <StageBadge name={a.pipeline_stages.name} kind={kind} />}
                  </p>
                </div>
                {isHr(m) && <StageSelect applicationId={a.id} currentStageId={a.stage_id} stages={stages} />}
              </div>

              {!closed && at >= 0 && (
                <div className="mt-4 rounded-2xl border border-line bg-surface p-4 text-sm sm:hidden">
                  <p>
                    <span className="text-ink-muted">Stage {at + 1} of {flow.length}: </span>
                    <span className="font-medium">{flow[at].name}{flow[at].kind === "interview" && upcoming ? ` · ${shortWhen(upcoming.scheduled_at)}` : ""}</span>
                  </p>
                  <div aria-hidden className="mt-3 flex gap-1">
                    {flow.map((s, i) => <span key={s.id} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-accent" : "bg-surface-muted"}`} />)}
                  </div>
                </div>
              )}
              <ol aria-label="Hiring stages" className="mt-4 hidden overflow-x-auto rounded-2xl border border-line bg-surface text-sm sm:flex">
                {flow.map((s, i) => {
                  const done = !closed && at > i;
                  const current = !closed && at === i;
                  return (
                    <li key={s.id} aria-current={current ? "step" : undefined}
                      className={`flex min-h-12 min-w-32 flex-1 items-center justify-center gap-1.5 border-l border-line px-3 text-center first:border-l-0 ${
                        current ? "bg-band font-medium text-band-ink" : done ? "bg-surface-muted text-ink" : "text-ink-muted"
                      }`}>
                      {done && <Icon d="m5 12.5 4.5 4.5L19 7.5" />}
                      <span>{s.name}{current && s.kind === "interview" && upcoming ? ` · ${shortWhen(upcoming.scheduled_at)}` : ""}</span>
                      {done && <span className="sr-only">(done)</span>}
                    </li>
                  );
                })}
              </ol>
              {closed && (
                <p className="mt-2 text-sm text-ink-muted">
                  {kind === "rejected" ? "Not progressing" : "Withdrew"} since {formatDate(a.stage_changed_at, tz)}{a.rejection_reason ? ` · Reason: ${a.rejection_reason}` : ""}.
                </p>
              )}

              <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
                <div className="space-y-6 lg:col-span-7 xl:col-span-8">
                  <Panel id={`match-${a.id}`} title="Match with job requirements" hint="Helps you sort and compare — it is not a decision. Read the CV before you decide.">
                    <ResumeMatch applicationId={a.id} jobId={a.job_id} summary={matchSummary(a)} />
                  </Panel>

                  {(jobTestOf(a) || byApp(psyRes.data, a.id).length > 0 || (isHr(m) && liveTests.length > 0)) && (
                    <Panel id={`psy-${a.id}`} title="Psychometric questionnaire" hint="Answered at the Assessment stage, before the interview.">
                      <Questionnaire applicationId={a.id} view={questionnaireView(a.id)} jobTest={jobTestOf(a)} tests={liveTests}
                        canManage={isHr(m)} closed={closed} />
                    </Panel>
                  )}

                  <Panel id={`answers-${a.id}`} title="Screening answers">
                    {answers.length === 0 ? (
                      <p className="text-sm text-ink-muted">No screening questions for this job.</p>
                    ) : (
                      <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
                        {answers.map((ans, i) => (
                          <div key={i}>
                            <dt className="text-ink-muted">{ans.question}</dt>
                            <dd className="mt-1 whitespace-pre-line text-base">{ans.answer === "yes" ? "Yes" : ans.answer === "no" ? "No" : ans.answer}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </Panel>

                  <Panel id={`cv-${a.id}`} title="CV file">
                    <Resume file={a.candidate_files} />
                  </Panel>
                </div>

                <div className="space-y-6 lg:col-span-5 xl:col-span-4">
                  <Panel id={`interviews-${a.id}`} title="Interviews">
                    <Interviews
                      applicationId={a.id}
                      interviews={interviewViews(a.id)}
                      members={mentionable}
                      canSchedule={isHr(m)}
                      inInterviewStage={kind === "interview"}
                    />
                  </Panel>

                  <Panel id={`notes-${a.id}`} title="Notes" hint="Visible to HR and the hiring manager.">
                    <Notes applicationId={a.id} notes={noteViews(a.id)} members={mentionable} />
                  </Panel>

                  <Panel id={`history-${a.id}`} title="Stage history" hint="Newest first">
                    <ol className="relative space-y-4 text-sm before:absolute before:bottom-2 before:left-[0.9rem] before:top-2 before:w-px before:bg-line">
                      {history.map((h) => (
                        <li key={h.id} className="relative flex gap-3">
                          <span aria-hidden className="relative grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface text-accent">
                            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
                          </span>
                          <div className="min-w-0 pt-0.5">
                            <p className="font-medium">
                              {h.from_stage_id ? `Moved ${stageName.get(h.from_stage_id)} → ${stageName.get(h.to_stage_id)}` : `Applied (${stageName.get(h.to_stage_id)})`}
                            </p>
                            <p className="text-xs text-ink-muted">
                              {h.changed_by ? `${memberName.get(h.changed_by) ?? "Former member"} · ` : ""}{formatDateTime(h.changed_at, tz)}
                            </p>
                            {h.reason && <p className="mt-0.5 text-ink-muted">Reason: {h.reason}</p>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </Panel>

                  <Panel id={`emails-${a.id}`} title="Emails">
                    {messages.length === 0 ? (
                      <p className="text-sm text-ink-muted">No emails sent yet.</p>
                    ) : (
                      <ul className="divide-y divide-line text-sm">
                        {messages.map((msg) => (
                          <li key={msg.id} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
                            <span className="font-medium">{msg.subject ?? templateLabel(msg.template_key)}</span>
                            <span className="text-ink-muted">{messageStatus(msg, tz)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>

                  {isHr(m) && consent.length > 0 && (
                    <Panel id={`consent-${a.id}`} title="Consent (PDPA)">
                      <ul className="space-y-2 text-sm">
                        {consent.map((c) => {
                          const notice = c.consent_notices as unknown as { version: number; locale: string } | null;
                          return (
                            <li key={c.id}>
                              {c.purpose === "talent_pool" ? "Joined the talent pool" : "Agreed to privacy notice"} (notice v{notice?.version}, {notice?.locale?.toUpperCase()}) on {formatDate(c.given_at, tz)}
                              {c.withdrawn_at && <span className="text-red-700 dark:text-red-400"> · withdrawn {formatDate(c.withdrawn_at, tz)}</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </Panel>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

const secondaryBtn =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent";

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
}

/** Card: surface, 24 px radius, 20 px title with an optional muted hint. */
function Panel({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <h3 id={id} className="text-xl font-medium tracking-tight">{title}</h3>
      {hint && <p className="mt-1 text-sm text-ink-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Same shape as the page: breadcrumb, identity, details strip, stepper and two columns of cards. */
function CandidateSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse">
      <span className="sr-only">Loading candidate…</span>
      <div className="h-4 w-48 rounded-full bg-surface-muted" />
      <div className="mt-5 flex gap-5">
        <div className="size-16 shrink-0 rounded-full bg-surface-muted" />
        <div className="flex-1 space-y-3"><div className="h-7 w-64 max-w-full rounded-full bg-surface-muted" /><div className="h-4 w-80 max-w-full rounded-full bg-surface-muted" /></div>
      </div>
      <div className="mt-6 h-16 rounded-2xl bg-surface-muted" />
      <div className="mt-10 h-12 rounded-2xl bg-surface-muted" />
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="h-96 rounded-3xl bg-surface-muted lg:col-span-8" />
        <div className="h-72 rounded-3xl bg-surface-muted lg:col-span-4" />
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Resume({ file }: { file: Application["candidate_files"] }) {
  if (!file) return <p className="text-sm text-ink-muted">No CV attached.</p>;
  const size = `${(file.size_bytes / 1024 / 1024).toFixed(1)} MB`;
  const isPdf = file.mime_type === "application/pdf";

  if (file.scan_status === "infected") {
    return (
      <p className="text-sm text-red-700 dark:text-red-400">
        {file.original_name} was flagged by the virus scan and cannot be opened.
      </p>
    );
  }
  return (
    <div className="text-sm">
      {/* A plain link (not next/link): every open is a fresh, audited request. */}
      <a href={`/app/files/${file.id}`} target="_blank" rel="noopener noreferrer"
        className={secondaryBtn}>
        {isPdf ? "Open CV" : "Download CV"}
        <span className="font-normal text-ink-muted">({isPdf ? "PDF" : "Word"}, {size})</span>
      </a>
      <p className="mt-2 break-all text-ink-muted">{file.original_name}</p>
      {file.scan_status !== "clean" && (
        <p className="mt-1 text-amber-800 dark:text-amber-400">Not virus-scanned yet. Open only if you trust the source.</p>
      )}
    </div>
  );
}

const TEMPLATE_LABEL: Record<string, string> = {
  application_received: "Application received",
  interview_invite: "Interview invitation",
  offer_pending: "Offer pending",
  rejected: "Not progressing",
  psychometric_invite: "Questionnaire invitation",
};
const templateLabel = (key: string | null) => (key && TEMPLATE_LABEL[key]) || "Email";

function messageStatus(
  msg: { status: string; sent_at: string | null; send_after: string },
  tz: string,
): string {
  switch (msg.status) {
    case "sent":
      return `Sent ${msg.sent_at ? formatDate(msg.sent_at, tz) : ""}`;
    case "queued":
      return Date.parse(msg.send_after) > Date.now() ? `Scheduled for ${formatDate(msg.send_after, tz)}` : "Sending…";
    case "sending":
      return "Sending…";
    case "cancelled":
      return "Cancelled";
    default:
      return "Failed to send";
  }
}

/** "Yes, since …" from the candidate's consent records (HR only). */
function talentPool(records: { purpose: string; given_at: string; withdrawn_at: string | null }[] | null, tz: string) {
  const all = (records ?? []).filter((r) => r.purpose === "talent_pool");
  const active = all.find((r) => !r.withdrawn_at);
  if (active) return <span className="text-emerald-800 dark:text-emerald-400">Yes, since {formatDate(active.given_at, tz)}</span>;
  const left = all.filter((r) => r.withdrawn_at).sort((a, b) => Date.parse(b.withdrawn_at!) - Date.parse(a.withdrawn_at!))[0];
  return <span className="text-ink-muted">{left ? `No (left ${formatDate(left.withdrawn_at!, tz)})` : "No"}</span>;
}
