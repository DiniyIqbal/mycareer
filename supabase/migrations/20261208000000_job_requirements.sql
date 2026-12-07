-- Structured job requirements for the candidate scorecard:
--   { "experience": { "years": 3, "required": true },
--     "education":  { "level": "diploma", "required": false },
--     "languages":  { "names": ["Bahasa Melayu", "English"], "required": true } }
-- Internal only: like jobs.keywords, not among the columns granted to visitors.
alter table public.jobs
  add column requirements jsonb not null default '{}'::jsonb
    check (jsonb_typeof(requirements) = 'object');
