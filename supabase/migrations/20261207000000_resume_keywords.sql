-- Resume keyword matching.
--
-- jobs.keywords: what HR looks for in resumes for this vacancy, as
--   [{ "term": "SQL | MySQL", "weight": 1-3, "required": bool }].
--   Internal only: anonymous visitors have column-level grants on jobs, and
--   this column is deliberately not among them.
--
-- resume_texts: plain text read from each resume (PDF or DOCX) so it can be
--   searched and highlighted. It is the resume's content, so it has the
--   resume's access rules (HR, or hiring managers on an assigned job), is
--   written only by the server, and goes when the file goes (candidate
--   erasure, retention, replaced resume) through the cascade.

alter table public.jobs
  add column keywords jsonb not null default '[]'::jsonb
    check (jsonb_typeof(keywords) = 'array' and jsonb_array_length(keywords) <= 40);

create table public.resume_texts (
  file_id       uuid primary key,
  org_id        uuid not null,
  -- done: text found · empty: no text layer (e.g. a scanned image) · failed: unreadable
  status        text not null check (status in ('done', 'empty', 'failed')),
  body          text not null default '' check (length(body) <= 100000),
  pages         int,
  extracted_at  timestamptz not null default now(),
  foreign key (org_id, file_id) references public.candidate_files(org_id, id) on delete cascade
);

alter table public.resume_texts enable row level security;

create policy "read accessible resume texts" on public.resume_texts
  for select to authenticated using (
    private.is_hr(org_id)
    or exists (select 1 from public.candidate_files f
               where f.id = file_id and private.can_access_candidate(f.candidate_id))
  );

revoke all on public.resume_texts from anon, authenticated;
grant select on public.resume_texts to authenticated;
grant all on public.resume_texts to service_role;
