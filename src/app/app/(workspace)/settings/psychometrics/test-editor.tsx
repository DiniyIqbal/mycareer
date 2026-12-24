"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { MAX_QUESTIONS, SCALE_LABELS } from "@/lib/psychometrics/score";
import { deleteTest, saveTest, setArchived } from "./actions";

type Row = { key: string; id?: string; text_en: string; text_ms: string; trait: string; reverse: boolean };

export type EditableTest = {
  id: string | null;
  name: string;
  name_ms: string;
  intro_en: string;
  intro_ms: string;
  due_days: number;
  archived: boolean;
  questions: { id: string; text_en: string; text_ms: string; trait: string; reverse: boolean }[];
  /** How many candidates were sent this questionnaire (they keep the version they received). */
  sent: number;
  jobs: { id: string; title: string }[];
};

const field = "block min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-[invalid=true]:border-red-700 sm:text-sm";
const label = "mb-1.5 block text-sm font-medium text-ink";
const hint = "mt-1 text-xs text-ink-muted";
const btnSecondary = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";
const iconBtn = "inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-ink outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40";

let seq = 0;
const newKey = () => `new-${++seq}`;

export function TestEditor({ test }: { test: EditableTest }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(test.name);
  const [nameMs, setNameMs] = useState(test.name_ms);
  const [intro, setIntro] = useState(test.intro_en);
  const [introMs, setIntroMs] = useState(test.intro_ms);
  const [days, setDays] = useState(String(test.due_days));
  const [rows, setRows] = useState<Row[]>(() => test.questions.map((q) => ({ ...q, key: q.id })));
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string; field?: string } | null>(null);
  const [announce, setAnnounce] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);
  const deleteRef = useRef<HTMLDialogElement>(null);
  const focusKey = useRef<string | null>(null);

  // Traits already used, offered as suggestions so spelling stays consistent (they group the scores).
  const traits = [...new Set(rows.map((r) => r.trait.trim()).filter(Boolean))];

  useEffect(() => {
    if (result?.tone === "error") errorRef.current?.focus();
  }, [result]);

  useEffect(() => {
    if (!focusKey.current) return;
    document.getElementById(`q-${focusKey.current}-text_en`)?.focus();
    focusKey.current = null;
  }, [rows]);

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    const key = newKey();
    const lastTrait = rows.at(-1)?.trait ?? "";
    focusKey.current = key;
    setRows((rs) => [...rs, { key, text_en: "", text_ms: "", trait: lastTrait, reverse: false }]);
    setAnnounce(`Statement ${rows.length + 1} added.`);
  };
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    setRows((rs) => { const n = [...rs]; [n[i], n[j]] = [n[j], n[i]]; return n; });
    setAnnounce(`Statement moved to position ${j + 1} of ${rows.length}.`);
    requestAnimationFrame(() => document.getElementById(`q-${rows[i].key}-${by < 0 ? "up" : "down"}`)?.focus());
  };
  const remove = (i: number) => {
    setRows((rs) => rs.filter((_, k) => k !== i));
    setAnnounce(`Statement ${i + 1} removed.`);
    requestAnimationFrame(() => (document.getElementById(rows[i + 1] ? `q-${rows[i + 1].key}-text_en` : "add-statement"))?.focus());
  };

  // Server validation reports e.g. "questions.2.text_en"; map it to that row's field.
  const invalid = (f: string, i?: number) => {
    const target = i === undefined ? f : `questions.${i}.${f}`;
    return result?.tone === "error" && result.field === target ? true : undefined;
  };
  const described = (f: string, i?: number) => (invalid(f, i) ? "editor-error" : undefined);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    startTransition(async () => {
      const r = await saveTest({
        id: test.id ?? undefined, name, name_ms: nameMs, intro_en: intro, intro_ms: introMs,
        due_days: Number(days),
        questions: rows.map(({ id, text_en, text_ms, trait, reverse }) => ({ id, text_en, text_ms, trait, reverse })),
      });
      if (!r.ok) {
        setResult({ tone: "error", text: r.error, field: r.field });
        return;
      }
      setResult({ tone: "ok", text: r.message });
      if (!test.id && r.id) router.replace(`/app/settings/psychometrics/${r.id}`);
    });
  }

  function archive(archived: boolean) {
    startTransition(async () => {
      const r = await setArchived({ id: test.id!, archived });
      setResult(r.ok ? { tone: "ok", text: r.message } : { tone: "error", text: r.error });
    });
  }

  function confirmDelete() {
    startTransition(async () => {
      const r = await deleteTest({ id: test.id! });
      if (!r.ok) {
        deleteRef.current?.close();
        setResult({ tone: "error", text: r.error });
        return;
      }
      router.replace("/app/settings/psychometrics");
    });
  }

  const title = test.id ? (test.name || "Questionnaire") : "New questionnaire";

  return (
    <form onSubmit={save} noValidate className="mt-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[28px] font-medium leading-tight tracking-tight text-balance">{title}</h1>
        {test.archived && <p className="rounded-full bg-surface-muted px-3 py-1 text-sm font-medium text-ink">Archived: jobs cannot use it</p>}
      </div>
      {test.id && (
        <p className="mt-1.5 text-sm text-ink-muted">
          {test.jobs.length ? <>Used by {test.jobs.map((j, i) => <span key={j.id}>{i > 0 && ", "}<Link href={`/app/jobs/${j.id}`} className="font-medium text-accent-ink underline underline-offset-2">{j.title}</Link></span>)}. </> : "Not used by any job yet. Pick it on a job's page. "}
          {test.sent > 0 && `Sent to ${test.sent.toLocaleString("en-MY")} ${test.sent === 1 ? "candidate" : "candidates"}; they keep the version they received.`}
        </p>
      )}

      <div aria-live="polite" className="sr-only">{announce}</div>
      {result && (
        <div ref={errorRef} tabIndex={-1} id={result.tone === "error" ? "editor-error" : undefined}
          role={result.tone === "error" ? "alert" : "status"}
          className={`mt-5 rounded-2xl border px-4 py-3 text-sm outline-none ${result.tone === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-line bg-accent-soft text-accent-ink"}`}>
          {result.text}
        </div>
      )}

      <section aria-labelledby="about-heading" className="mt-6 rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
        <h2 id="about-heading" className="text-xl font-medium tracking-tight">About this questionnaire</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className={label}>Name</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required
              aria-invalid={invalid("name")} aria-describedby={["name-hint", described("name")].filter(Boolean).join(" ")} className={field} />
            <p id="name-hint" className={hint}>Candidates see this, e.g. &ldquo;Work style questionnaire&rdquo;.</p>
          </div>
          <div>
            <label htmlFor="name_ms" className={label}>Name in Malay (optional)</label>
            <input id="name_ms" value={nameMs} onChange={(e) => setNameMs(e.target.value)} maxLength={120} lang="ms"
              aria-invalid={invalid("name_ms")} aria-describedby={["name_ms-hint", described("name_ms")].filter(Boolean).join(" ")} className={field} />
            <p id="name_ms-hint" className={hint}>Shown to candidates using the Malay site. Leave empty to use the English name.</p>
          </div>
          <div>
            <label htmlFor="intro" className={label}>Introduction (optional)</label>
            <textarea id="intro" value={intro} onChange={(e) => setIntro(e.target.value)} rows={4} maxLength={2000}
              aria-invalid={invalid("intro_en")} aria-describedby={["intro-hint", described("intro_en")].filter(Boolean).join(" ")} className={field} />
            <p id="intro-hint" className={hint}>Shown above the statements. Say how long it takes and that there are no right or wrong answers.</p>
          </div>
          <div>
            <label htmlFor="intro_ms" className={label}>Introduction in Malay (optional)</label>
            <textarea id="intro_ms" value={introMs} onChange={(e) => setIntroMs(e.target.value)} rows={4} maxLength={2000} lang="ms"
              aria-invalid={invalid("intro_ms")} aria-describedby={described("intro_ms")} className={field} />
          </div>
          <div>
            <label htmlFor="due_days" className={label}>Days to answer</label>
            <input id="due_days" type="number" inputMode="numeric" min={1} max={30} value={days} onChange={(e) => setDays(e.target.value)}
              aria-invalid={invalid("due_days")} aria-describedby={["due-hint", described("due_days")].filter(Boolean).join(" ")} className={`${field} sm:max-w-32`} />
            <p id="due-hint" className={hint}>1 to 30 days from when it is sent. You can give a candidate more time later.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="statements-heading" className="mt-6 rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="statements-heading" className="text-xl font-medium tracking-tight">Statements</h2>
          <p className="text-sm text-ink-muted tabular-nums">{rows.length} of {MAX_QUESTIONS}</p>
        </div>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          Candidates rate each statement from {SCALE_LABELS.en[0].toLowerCase()} (1) to {SCALE_LABELS.en[4].toLowerCase()} (5).
          Statements with the same trait are averaged together. Mark a statement as reverse-scored when agreeing with it means
          less of the trait.
        </p>
        <datalist id="trait-options">{traits.map((t) => <option key={t} value={t} />)}</datalist>

        {rows.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-line bg-surface-muted/40 px-4 py-6 text-center text-sm text-ink-muted">
            No statements yet. Add the first one below.
          </p>
        ) : (
          <ol className="mt-4 space-y-3">
            {rows.map((r, i) => (
              <li key={r.key} className="rounded-2xl border border-line bg-surface-muted/40 p-4">
                <fieldset>
                  <legend className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
                    Statement {i + 1}
                  </legend>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`q-${r.key}-text_en`} className={label}>English</label>
                      <textarea id={`q-${r.key}-text_en`} rows={2} maxLength={300} value={r.text_en}
                        onChange={(e) => update(r.key, { text_en: e.target.value })}
                        aria-invalid={invalid("text_en", i)} aria-describedby={described("text_en", i)} className={field} />
                    </div>
                    <div>
                      <label htmlFor={`q-${r.key}-text_ms`} className={label}>Malay (optional)</label>
                      <textarea id={`q-${r.key}-text_ms`} rows={2} maxLength={300} value={r.text_ms} lang="ms"
                        onChange={(e) => update(r.key, { text_ms: e.target.value })}
                        aria-invalid={invalid("text_ms", i)} aria-describedby={described("text_ms", i)} className={field} />
                    </div>
                    <div>
                      <label htmlFor={`q-${r.key}-trait`} className={label}>Trait</label>
                      <input id={`q-${r.key}-trait`} list="trait-options" maxLength={60} value={r.trait} placeholder="e.g. Teamwork"
                        onChange={(e) => update(r.key, { trait: e.target.value })}
                        aria-invalid={invalid("trait", i)} aria-describedby={described("trait", i)} className={field} />
                    </div>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 self-end text-sm">
                      <input type="checkbox" checked={r.reverse} onChange={(e) => update(r.key, { reverse: e.target.checked })}
                        className="size-5 shrink-0 cursor-pointer accent-[var(--color-accent)]" />
                      <span>Reverse-scored <span className="text-ink-muted">(agreeing means less of the trait)</span></span>
                    </label>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1">
                    <button type="button" id={`q-${r.key}-up`} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move statement ${i + 1} up`} className={iconBtn}>
                      <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5-5 5 5" /></svg>
                    </button>
                    <button type="button" id={`q-${r.key}-down`} onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move statement ${i + 1} down`} className={iconBtn}>
                      <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
                    </button>
                    <button type="button" onClick={() => remove(i)}
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-3 text-sm font-medium text-red-800 underline underline-offset-2 outline-offset-2 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-accent">
                      Remove<span className="sr-only"> statement {i + 1}</span>
                    </button>
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
        )}
        <button type="button" id="add-statement" onClick={add} disabled={rows.length >= MAX_QUESTIONS} className={`${btnSecondary} mt-4`}>
          <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>
          Add statement
        </button>
      </section>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {test.id && (test.archived
            ? <button type="button" onClick={() => archive(false)} disabled={pending} className={btnSecondary}>Restore</button>
            : <button type="button" onClick={() => archive(true)} disabled={pending} className={btnSecondary}>Archive</button>)}
          {test.id && (
            <button type="button" onClick={() => deleteRef.current?.showModal()} disabled={pending}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-medium text-red-800 underline underline-offset-2 outline-offset-2 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-accent">
              Delete questionnaire
            </button>
          )}
        </div>
        <button type="submit" disabled={pending} aria-disabled={pending}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-accent px-6 text-sm font-medium text-ink-inverse outline-offset-2 transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-50">
          {pending ? "Saving…" : test.id ? "Save changes" : "Create questionnaire"}
        </button>
      </div>

      <dialog ref={deleteRef} aria-labelledby="delete-title" aria-describedby="delete-desc"
        className="mx-4 my-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-black/40 sm:mx-auto">
        <div className="space-y-4 p-5 sm:p-6">
          <h2 id="delete-title" className="text-lg font-semibold leading-snug">Delete {test.name || "this questionnaire"}?</h2>
          <p id="delete-desc" className="text-sm leading-relaxed text-ink-muted">
            {test.jobs.length ? `${test.jobs.length} ${test.jobs.length === 1 ? "job stops" : "jobs stop"} sending a questionnaire. ` : ""}
            Answers candidates already gave are kept on their profiles. This cannot be undone; archive it instead to keep it for later.
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" onClick={() => deleteRef.current?.close()} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={confirmDelete} disabled={pending}
              className="min-h-11 cursor-pointer rounded-full bg-danger px-5 text-sm font-medium text-white transition-colors hover:bg-danger-strong disabled:opacity-50">
              Delete
            </button>
          </div>
        </div>
      </dialog>
    </form>
  );
}
