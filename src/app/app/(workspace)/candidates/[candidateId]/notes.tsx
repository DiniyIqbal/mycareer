"use client";

import { useId, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { NOTE_MAX, splitMentions, type Mentionable } from "@/lib/notes/mentions";
import { addNote, deleteNote, updateNote, type NoteResult } from "./notes-actions";

export type NoteView = {
  id: string;
  authorName: string;
  mine: boolean;
  body: string;
  mentions: string[];
  createdLabel: string;
  edited: boolean;
};

export function Notes({ applicationId, notes, members }: {
  applicationId: string;
  notes: NoteView[];
  members: Mentionable[];
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const nameById = new Map(members.map((m) => [m.id, m.name]));

  return (
    <div className="space-y-4">
      {notes.length === 0 && <p className="text-sm text-ink-muted">No notes yet. Notes are visible to HR and the hiring manager.</p>}
      <ul className="space-y-3">
        {notes.map((n) => (
          <li key={n.id} className="rounded-2xl border border-line bg-surface p-3.5 text-sm">
            <p className="mb-1 text-xs text-ink-muted">
              <span className="font-medium text-ink">{n.authorName}</span> · {n.createdLabel}
              {n.edited && " · edited"}
            </p>
            {editing === n.id ? (
              <NoteEditor members={members} initialBody={n.body} initialMentions={n.mentions} submitLabel="Save"
                onCancel={() => setEditing(null)}
                onSubmit={(body, mentions) => updateNote({ noteId: n.id, body, mentions })}
                onDone={() => setEditing(null)} />
            ) : (
              <>
                <p className="whitespace-pre-line break-words">
                  {splitMentions(n.body, n.mentions.map((id) => nameById.get(id) ?? "")).map((part, i) =>
                    part.mention ? (
                      <span key={i} className="rounded bg-sky-100 px-0.5 font-medium text-sky-900 dark:bg-sky-950 dark:text-sky-200">{part.text}</span>
                    ) : (
                      <span key={i}>{part.text}</span>
                    ),
                  )}
                </p>
                {n.mine && <NoteActions noteId={n.id} onEdit={() => setEditing(n.id)} />}
              </>
            )}
          </li>
        ))}
      </ul>
      <NoteEditor members={members} initialBody="" initialMentions={[]} submitLabel="Add note"
        onSubmit={(body, mentions) => addNote({ applicationId, body, mentions })} />
    </div>
  );
}

function NoteActions({ noteId, onEdit }: { noteId: string; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="-mb-2 mt-1 flex gap-1 text-xs">
      <button type="button" className="min-h-11 cursor-pointer rounded-full px-2 font-medium text-ink-muted underline underline-offset-2 hover:text-ink" onClick={onEdit}>Edit</button>
      <button type="button" className="min-h-11 cursor-pointer rounded-full px-2 font-medium text-red-700 underline underline-offset-2 disabled:opacity-50 dark:text-red-400" disabled={pending}
        onClick={() => {
          if (!confirm("Delete this note?")) return;
          start(async () => {
            const r = await deleteNote({ noteId });
            if (!r.ok) setError(r.error);
          });
        }}>
        {pending ? "Deleting…" : "Delete"}
      </button>
      {error && <span role="alert" className="text-red-700 dark:text-red-400">{error}</span>}
    </div>
  );
}

/** Textarea with an @mention picker (type @ then a name; arrows + Enter to pick). */
function NoteEditor({ members, initialBody, initialMentions, submitLabel, onSubmit, onCancel, onDone }: {
  members: Mentionable[];
  initialBody: string;
  initialMentions: string[];
  submitLabel: string;
  onSubmit: (body: string, mentions: string[]) => Promise<NoteResult>;
  onCancel?: () => void;
  onDone?: () => void;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState(initialBody);
  const [mentions, setMentions] = useState<string[]>(initialMentions);
  const [query, setQuery] = useState<{ text: string; start: number } | null>(null);
  const [active, setActive] = useState(0);
  const [message, setMessage] = useState<{ tone: "error" | "warning"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const matches = query
    ? members.filter((m) => m.name.toLowerCase().includes(query.text.toLowerCase())).slice(0, 6)
    : [];
  const open = matches.length > 0;

  function detect(value: string, caret: number) {
    const before = value.slice(0, caret);
    const at = before.lastIndexOf("@");
    if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return setQuery(null);
    const text = before.slice(at + 1);
    if (text.length > 40 || text.includes("\n")) return setQuery(null);
    setQuery({ text, start: at });
    setActive(0);
  }

  function pick(m: Mentionable) {
    const el = ref.current;
    if (!el || !query) return;
    const caret = el.selectionStart;
    const next = `${body.slice(0, query.start)}@${m.name} ${body.slice(caret)}`;
    setBody(next);
    setMentions((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
    setQuery(null);
    const pos = query.start + m.name.length + 2;
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos); });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % matches.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(matches[active]); return; }
      if (e.key === "Escape") { e.preventDefault(); setQuery(null); return; }
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
  }

  function submit() {
    if (!body.trim()) return;
    start(async () => {
      const r = await onSubmit(body, mentions);
      if (!r.ok) return setMessage({ tone: "error", text: r.error });
      setMessage(r.warning ? { tone: "warning", text: r.warning } : null);
      if (onDone) {
        if (!r.warning) onDone();
      } else {
        setBody("");
        setMentions([]);
      }
    });
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">{submitLabel === "Save" ? "Edit note" : "New note"}</label>
      <textarea ref={ref} id={id} value={body} rows={3} maxLength={NOTE_MAX}
        placeholder="Add a note. Type @ to mention a colleague."
        aria-controls={open ? `${id}-list` : undefined} aria-autocomplete="list"
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        onChange={(e) => { setBody(e.target.value); detect(e.target.value, e.target.selectionStart); }}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
        className="block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent" />
      {open && (
        <ul id={`${id}-list`} role="listbox"
          className="absolute z-10 mt-1 w-64 overflow-hidden rounded-xl border border-line bg-surface text-sm shadow-pop">
          {matches.map((m, i) => (
            <li key={m.id} id={`${id}-opt-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(m); }}
              className="cursor-pointer px-3 py-2 aria-selected:bg-accent-soft aria-selected:text-accent-ink">
              {m.name}
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p role={message.tone === "error" ? "alert" : "status"}
          className={`mt-1 text-xs ${message.tone === "error" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>
          {message.text}
        </p>
      )}
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={submit} disabled={pending || !body.trim()}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-ink px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-ink/85 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="min-h-11 cursor-pointer rounded-full px-3 text-sm font-medium text-ink-muted underline underline-offset-2 hover:text-ink">Cancel</button>}
      </div>
    </div>
  );
}
