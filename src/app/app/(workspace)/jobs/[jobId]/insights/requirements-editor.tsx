"use client";

import { useId, useState, useTransition } from "react";
import { EDU_LABEL, EDU_LEVELS, LANGUAGES, type EduLevel, type Requirements } from "@/lib/resume/requirements";
import { saveRequirements, type ActionResult } from "./actions";

const input = "rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";

/** Experience, education and languages a job needs; each can be a must-have. */
export function RequirementsEditor({ jobId, initial, canEdit }: { jobId: string; initial: Requirements; canEdit: boolean }) {
  const id = useId();
  const [years, setYears] = useState(initial.experience ? String(initial.experience.years) : "");
  const [expReq, setExpReq] = useState(initial.experience?.required ?? false);
  const [edu, setEdu] = useState<EduLevel | "">(initial.education?.level ?? "");
  const [eduReq, setEduReq] = useState(initial.education?.required ?? false);
  const [langs, setLangs] = useState<string[]>(initial.languages?.names ?? []);
  const [langReq, setLangReq] = useState(initial.languages?.required ?? false);
  const [custom, setCustom] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  const build = (): Requirements => ({
    ...(years.trim() ? { experience: { years: Number(years), required: expReq } } : {}),
    ...(edu ? { education: { level: edu, required: eduReq } } : {}),
    ...(langs.length ? { languages: { names: langs, required: langReq } } : {}),
  });
  // Field by field: stored JSON may come back with its keys in another order.
  const norm = (r: Requirements) => JSON.stringify([r.experience?.years, r.experience?.required, r.education?.level,
    r.education?.required, r.languages?.names, r.languages?.required]);
  const dirty = norm(build()) !== norm(initial);
  const options = [...Object.keys(LANGUAGES), ...langs.filter((l) => !(l in LANGUAGES))];
  const toggle = (name: string) => { setLangs((l) => (l.includes(name) ? l.filter((x) => x !== name) : [...l, name])); setResult(null); };
  const changed = <T,>(set: (v: T) => void) => (v: T) => { set(v); setResult(null); };

  if (!canEdit) {
    const r = initial;
    return r.experience || r.education || r.languages ? (
      <ul className="space-y-1 text-sm">
        {r.experience && <li>Experience: {r.experience.years}+ years{r.experience.required ? " · must-have" : ""}</li>}
        {r.education && <li>Education: {EDU_LABEL[r.education.level]} or higher{r.education.required ? " · must-have" : ""}</li>}
        {r.languages && <li>Languages: {r.languages.names.join(", ")}{r.languages.required ? " · must-have" : ""}</li>}
      </ul>
    ) : <p className="text-sm text-zinc-600 dark:text-zinc-400">No requirements set yet. A recruiter or admin can add them.</p>;
  }

  const mustHave = (checked: boolean, set: (v: boolean) => void, label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => changed(set)(e.target.checked)} className="size-4" aria-label={`${label} is a must-have`} />
      Must-have
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-2">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Work experience</legend>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor={`${id}-years`} className="sr-only">Minimum years of experience</label>
            <input id={`${id}-years`} type="number" min={0.5} max={40} step={0.5} inputMode="decimal" value={years}
              onChange={(e) => changed(setYears)(e.target.value)} placeholder="e.g. 2" className={`${input} w-24`} />
            <span className="text-sm text-zinc-600 dark:text-zinc-400">years or more</span>
            {mustHave(expReq, setExpReq, "Experience")}
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Counted from the dates in the CV&apos;s work history. Leave empty to ignore.</p>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Education</legend>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor={`${id}-edu`} className="sr-only">Minimum education level</label>
            <select id={`${id}-edu`} value={edu} onChange={(e) => changed(setEdu)(e.target.value as EduLevel | "")} className={input}>
              <option value="">Any</option>
              {EDU_LEVELS.map((l) => <option key={l} value={l}>{EDU_LABEL[l]} or higher</option>)}
            </select>
            {mustHave(eduReq, setEduReq, "Education")}
          </div>
        </fieldset>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Languages</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((name) => (
            <label key={name} className="flex items-center gap-1.5 rounded-full border border-zinc-300 px-3 py-1 text-sm has-checked:border-sky-600 has-checked:bg-sky-50 dark:border-zinc-700 dark:has-checked:bg-sky-950">
              <input type="checkbox" checked={langs.includes(name)} onChange={() => toggle(name)} className="size-3.5" />
              {name}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={`${id}-lang`} className="sr-only">Another language</label>
          <input id={`${id}-lang`} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={60} placeholder="Another language, e.g. Iban"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (custom.trim() && !langs.includes(custom.trim())) toggle(custom.trim()); setCustom(""); } }}
            className={`${input} w-56`} />
          <button type="button" disabled={!custom.trim() || langs.length >= 10}
            onClick={() => { if (!langs.includes(custom.trim())) toggle(custom.trim()); setCustom(""); }}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium disabled:opacity-50 dark:border-zinc-700">Add</button>
          {mustHave(langReq, setLangReq, "Languages")}
        </div>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">English and Malay names both count, e.g. &quot;Inggeris&quot; for English, &quot;Melayu&quot; for Bahasa Melayu.</p>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending || !dirty}
          onClick={() => start(async () => setResult(await saveRequirements({ jobId, requirements: build() })))}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Saving…" : "Save requirements"}
        </button>
        {dirty && !pending && <span className="text-sm text-zinc-600 dark:text-zinc-400">Unsaved changes</span>}
        {result && (
          <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-green-700 dark:text-green-500" : "text-red-700 dark:text-red-400"}`}>
            {result.ok ? result.message : result.error}
          </p>
        )}
      </div>
    </div>
  );
}
