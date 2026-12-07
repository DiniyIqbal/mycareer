"use client";

import { useId, useState, useTransition } from "react";
import { MAX_KEYWORDS, WEIGHT_LABEL, type Keyword } from "@/lib/resume/keywords";
import { saveKeywords, type ActionResult } from "./actions";

const input = "rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";

/** What HR looks for in this job's resumes: term (with | alternatives), weight, must-have. */
export function KeywordEditor({ jobId, initial, suggestions, canEdit }: {
  jobId: string; initial: Keyword[]; suggestions: string[]; canEdit: boolean;
}) {
  const id = useId();
  const [rows, setRows] = useState<Keyword[]>(initial);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(rows) !== JSON.stringify(initial);
  const unused = suggestions.filter((s) => !rows.some((r) => r.term.toLowerCase() === s.toLowerCase()));

  const add = (term: string) => {
    const t = term.trim();
    if (!t || rows.length >= MAX_KEYWORDS || rows.some((r) => r.term.toLowerCase() === t.toLowerCase())) return;
    setRows((r) => [...r, { term: t, weight: 2, required: false }]);
    setResult(null);
  };
  const update = (i: number, patch: Partial<Keyword>) => { setRows((r) => r.map((k, j) => (j === i ? { ...k, ...patch } : k))); setResult(null); };

  if (!canEdit) {
    return rows.length ? (
      <ul className="flex flex-wrap gap-2 text-sm">
        {rows.map((k) => (
          <li key={k.term} className="rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700">
            {k.term} <span className="text-zinc-500 dark:text-zinc-400">· {WEIGHT_LABEL[k.weight]}{k.required ? " · must-have" : ""}</span>
          </li>
        ))}
      </ul>
    ) : <p className="text-sm text-zinc-600 dark:text-zinc-400">No keywords set yet. A recruiter or admin can add them.</p>;
  }

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-left text-zinc-600 dark:text-zinc-400">
            <tr><th className="pb-2 font-medium">Keyword</th><th className="pb-2 font-medium">Weight</th><th className="pb-2 font-medium">Must-have</th><th className="pb-2"><span className="sr-only">Remove</span></th></tr>
          </thead>
          <tbody>
            {rows.map((k, i) => (
              <tr key={i} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="py-2 pr-2">
                  <input aria-label={`Keyword ${i + 1}`} value={k.term} maxLength={120} onChange={(e) => update(i, { term: e.target.value })} className={`${input} w-full`} />
                </td>
                <td className="py-2 pr-2">
                  <select aria-label={`Weight for ${k.term || `keyword ${i + 1}`}`} value={k.weight}
                    onChange={(e) => update(i, { weight: Number(e.target.value) as Keyword["weight"] })} className={input}>
                    {([1, 2, 3] as const).map((w) => <option key={w} value={w}>{WEIGHT_LABEL[w]} (×{w})</option>)}
                  </select>
                </td>
                <td className="py-2 pr-2">
                  <input type="checkbox" aria-label={`${k.term || `Keyword ${i + 1}`} is a must-have`} checked={k.required}
                    onChange={(e) => update(i, { required: e.target.checked })} className="size-4" />
                </td>
                <td className="py-2 text-right">
                  <button type="button" onClick={() => { setRows((r) => r.filter((_, j) => j !== i)); setResult(null); }}
                    className="text-red-700 underline dark:text-red-400" aria-label={`Remove ${k.term || `keyword ${i + 1}`}`}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add(draft); setDraft(""); }}>
        <div>
          <label htmlFor={`${id}-new`} className="block text-sm font-medium">Add a keyword</label>
          <input id={`${id}-new`} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={120}
            placeholder="e.g. Excel, SQL | MySQL, driving licence" aria-describedby={`${id}-help`} className={`${input} mt-1 w-72 max-w-full`} />
        </div>
        <button type="submit" disabled={!draft.trim() || rows.length >= MAX_KEYWORDS}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium disabled:opacity-50 dark:border-zinc-700">Add</button>
      </form>
      <p id={`${id}-help`} className="text-xs text-zinc-600 dark:text-zinc-400">
        Whole words, any capitalisation. Separate spellings or languages with <code>|</code>, e.g. <code>driving licence | lesen memandu</code>.
      </p>

      {unused.length > 0 && (
        <div>
          <p className="text-sm font-medium">Suggestions from the job description</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {unused.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => add(s)}
                  className="rounded-full border border-dashed border-zinc-400 px-3 py-1 text-sm hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-900">
                  + {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending || !dirty}
          onClick={() => start(async () => setResult(await saveKeywords({ jobId, keywords: rows.map((r) => ({ ...r, term: r.term.trim() })) })))}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Saving…" : "Save keywords"}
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
