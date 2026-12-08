-- Interviews: powers "Upcoming interviews" on the dashboard.
-- One row per scheduled interview for an application. HR creates and edits;
-- hiring managers can read interviews for jobs they are assigned to.
-- Stores no applicant data beyond the link to the application.

create type public.interview_mode   as enum ('in_person', 'video', 'phone');
create type public.interview_status as enum ('scheduled', 'completed', 'cancelled', 'no_show');

create table public.interviews (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  application_id  uuid not null,
  interviewer_id  uuid,                                   -- a member of the same org
  scheduled_at    timestamptz not null,
  ends_at         timestamptz not null,
  mode            public.interview_mode not null default 'in_person',
  location        text check (location is null or char_length(location) <= 300),  -- room, address or meeting link
  status          public.interview_status not null default 'scheduled',
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_at > scheduled_at),
  foreign key (org_id, application_id) references public.applications(org_id, id) on delete cascade,
  foreign key (org_id, interviewer_id) references public.members(org_id, user_id) on delete set null (interviewer_id)
);
-- "Upcoming" lookups: per org, soonest first.
create index interviews_org_upcoming_idx on public.interviews(org_id, scheduled_at) where status = 'scheduled';
create index interviews_application_idx on public.interviews(application_id);
create trigger interviews_updated_at before update on public.interviews
  for each row execute function private.set_updated_at();

alter table public.interviews enable row level security;
revoke all on public.interviews from anon;
grant select, insert, update, delete on public.interviews to authenticated;
grant all on public.interviews to service_role;

create policy "read accessible interviews" on public.interviews
  for select to authenticated
  using (private.is_hr(org_id) or private.can_access_application(application_id));
create policy "hr create interviews" on public.interviews
  for insert to authenticated with check (private.is_hr(org_id));
create policy "hr update interviews" on public.interviews
  for update to authenticated using (private.is_hr(org_id)) with check (private.is_hr(org_id));
create policy "hr delete interviews" on public.interviews
  for delete to authenticated using (private.is_hr(org_id));
