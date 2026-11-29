"use client";

import { useRef, useState } from "react";
import { JobDescription } from "@/components/job-description";
import { hasMarkup, RECRUITER_TEMPLATE, toMarked } from "@/lib/jobs/description";

const btn = "rounded border border-zinc-300 px-2 py-1 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

/**
 * Description field with a small formatting toolbar, a recruiter template and
 * a preview. The textarea stays in the form (hidden in preview) so it submits.
 */
export function DescriptionEditor({ defaultValue, readOnly, invalid, className }: {
  defaultValue: string;
  readOnly?: boolean;
  invalid?: boolean;
  className: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [previewText, setPreviewText] = useState(defaultValue);
  const [plain, setPlain] = useState(!hasMarkup(defaultValue) && defaultValue.trim().length > 0);

  function setValue(value: string, caret?: number) {
    const el = ref.current!;
    el.value = value;
    setPlain(!hasMarkup(value) && value.trim().length > 0);
    el.focus();
    if (caret !== undefined) el.setSelectionRange(caret, caret);
  }

  /** Adds a prefix to every selected line (or the current one). */
  function prefixLines(prefix: string | ((n: number) => string)) {
    const el = ref.current!;
    const v = el.value;
    const start = v.lastIndexOf("\n", el.selectionStart - 1) + 1;
    const endIdx = v.indexOf("\n", el.selectionEnd);
    const end = endIdx === -1 ? v.length : endIdx;
    const lines = v.slice(start, end).split("\n").map((l, i) => {
      const p = typeof prefix === "function" ? prefix(i) : prefix;
      const bare = l.replace(/^\s*(#{1,3}\s+|[-*•]\s+|\d+[.)]\s+)/, "");
      return `${p}${bare}`;
    });
    const out = lines.join("\n");
    setValue(v.slice(0, start) + out + v.slice(end), start + out.length);
  }

  function bold() {
    const el = ref.current!;
    const v = el.value;
    const sel = v.slice(el.selectionStart, el.selectionEnd) || "bold text";
    const next = `${v.slice(0, el.selectionStart)}**${sel}**${v.slice(el.selectionEnd)}`;
    setValue(next, el.selectionStart + sel.length + 4);
  }

  function useTemplate() {
    const v = ref.current!.value.trim();
    if (v && !confirm("Replace the current description with the recruiter template?")) return;
    setValue(RECRUITER_TEMPLATE, 0);
  }

  return (
    <div>
      {!readOnly && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Description formatting">
          <button type="button" className={btn} disabled={preview} onClick={() => prefixLines("## ")} title="Section heading">Heading</button>
          <button type="button" className={btn} disabled={preview} onClick={() => prefixLines("- ")} title="Bullet list">• Bullets</button>
          <button type="button" className={btn} disabled={preview} onClick={() => prefixLines((n) => `${n + 1}. `)} title="Numbered list">1. Numbered</button>
          <button type="button" className={btn} disabled={preview} onClick={bold} title="Bold">Bold</button>
          <span className="mx-1 h-4 w-px bg-zinc-300 dark:bg-zinc-700" aria-hidden />
          <button type="button" className={btn} disabled={preview} onClick={useTemplate}>Use recruiter template</button>
          {plain && (
            <button type="button" className={btn} disabled={preview} onClick={() => setValue(toMarked(ref.current!.value))}
              title="Turn lines like 'Requirements:' into headings and the lines under them into bullets">
              Tidy up formatting
            </button>
          )}
          <span className="ml-auto flex overflow-hidden rounded border border-zinc-300 text-xs dark:border-zinc-700">
            <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}
              className="px-2 py-1 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:aria-pressed:bg-white dark:aria-pressed:text-zinc-900">Write</button>
            <button type="button" aria-pressed={preview} onClick={() => { setPreviewText(ref.current!.value); setPreview(true); }}
              className="px-2 py-1 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:aria-pressed:bg-white dark:aria-pressed:text-zinc-900">Preview</button>
          </span>
        </div>
      )}
      <textarea ref={ref} id="description" name="description" rows={16} maxLength={20000}
        defaultValue={defaultValue} readOnly={readOnly} aria-invalid={invalid} hidden={preview}
        onChange={(e) => setPlain(!hasMarkup(e.target.value) && e.target.value.trim().length > 0)}
        className={`${className} font-mono text-[13px] leading-6`} />
      {preview && (
        <div className="min-h-40 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
          {previewText.trim() ? <JobDescription text={previewText} /> : <p className="text-sm text-zinc-500 dark:text-zinc-400">Nothing to preview yet.</p>}
        </div>
      )}
      {!readOnly && (
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          <code>## Heading</code> · <code>- bullet</code> · <code>1. numbered</code> · <code>**bold**</code>. Candidates see clean headings and lists.
        </p>
      )}
    </div>
  );
}
