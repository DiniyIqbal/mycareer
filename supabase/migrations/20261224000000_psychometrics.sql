-- Psychometric questionnaires before the interview.
--
--   * HR builds agree/disagree (1–5) questionnaires in a shared library
--     (psychometric_tests) and picks one per job (jobs.psychometric_test_id).
--   * Moving a candidate to the new Assessment stage sends them that job's
--     questionnaire: an assignment row holding a snapshot of the questions
--     (later edits never change a test already sent) and an email inviting
--     them to answer on their application page. They can save and come back
--     until the due date; there is no timer.
--   * Gate: a candidate cannot enter Interview, Offer or Hired from an earlier
--     stage while their job has a questionnaire (or one was sent to them) and
--     it is neither submitted nor skipped. HR can skip it with a reason, which
--     is recorded in the audit log.
--   * Answers are personal data: they are deleted with the application and are
--     included in the candidate's data export. Scores are worked out in the app
--     from the snapshot and answers (src/lib/psychometrics/score.ts); nothing
--     derived is stored.

-- -----------------------------------------------------------------------------
-- Assessment stage (position 30, slot reserved in the MVP schema) for existing
-- organisations; new organisations get it from the trigger further down.
-- -----------------------------------------------------------------------------
insert into public.pipeline_stages(org_id, kind, name, public_label, position, is_terminal)
select id, 'assessment', 'Assessment', 'Assessment', 30, false from public.organisations
on conflict (org_id, kind) do nothing;

-- -----------------------------------------------------------------------------
-- Library of questionnaires
-- questions: [{ "id": uuid, "text_en": "...", "text_ms": "..." | null,
--               "trait": "Teamwork", "reverse": false }, ...]
-- Validated in the app; the database keeps the shape and size in check.
-- -----------------------------------------------------------------------------
create table public.psychometric_tests (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organisations(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 120),
  name_ms      text check (name_ms is null or char_length(name_ms) between 1 and 120),
  intro_en     text not null default '' check (char_length(intro_en) <= 2000),
  intro_ms     text check (intro_ms is null or char_length(intro_ms) <= 2000),
  questions    jsonb not null default '[]'::jsonb
                 check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 100),
  due_days     int not null default 7 check (due_days between 1 and 30),
  archived_at  timestamptz,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (org_id, id)
);
create index psychometric_tests_org_idx on public.psychometric_tests(org_id, name);
create trigger psychometric_tests_updated_at before update on public.psychometric_tests
  for each row execute function private.set_updated_at();

alter table public.psychometric_tests enable row level security;
revoke all on public.psychometric_tests from anon;
grant select, insert, update, delete on public.psychometric_tests to authenticated;
grant all on public.psychometric_tests to service_role;

create policy "members read psychometric tests" on public.psychometric_tests
  for select to authenticated using (private.is_org_member(org_id));
create policy "hr create psychometric tests" on public.psychometric_tests
  for insert to authenticated with check (private.is_hr(org_id));
create policy "hr update psychometric tests" on public.psychometric_tests
  for update to authenticated using (private.is_hr(org_id)) with check (private.is_hr(org_id));
create policy "hr delete psychometric tests" on public.psychometric_tests
  for delete to authenticated using (private.is_hr(org_id));

-- The questionnaire a job sends at the Assessment stage (none = no gate).
-- Internal: not among the job columns granted to visitors.
alter table public.jobs add column psychometric_test_id uuid;
alter table public.jobs add constraint jobs_psychometric_test_fk
  foreign key (org_id, psychometric_test_id) references public.psychometric_tests(org_id, id)
  on delete set null (psychometric_test_id);

-- -----------------------------------------------------------------------------
-- One questionnaire per application
-- status: sent → in_progress (answers saved) → submitted; or waived (HR
-- skipped it) or cancelled (application closed). "Overdue" is sent or
-- in_progress past due_at, worked out when shown.
-- -----------------------------------------------------------------------------
create table public.psychometric_assignments (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  application_id  uuid not null,
  test_id         uuid,
  test_name       text not null,
  snapshot        jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  status          text not null default 'sent'
                    check (status in ('sent', 'in_progress', 'submitted', 'waived', 'cancelled')),
  answers         jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  sent_by         uuid references auth.users(id) on delete set null,
  sent_at         timestamptz not null default now(),
  due_at          timestamptz not null,
  started_at      timestamptz,
  submitted_at    timestamptz,
  waived_by       uuid references auth.users(id) on delete set null,
  waived_at       timestamptz,
  waive_reason    text check (waive_reason is null or char_length(waive_reason) between 3 and 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, id),
  unique (application_id),
  check (status <> 'submitted' or submitted_at is not null),
  check (status <> 'waived' or (waived_at is not null and waive_reason is not null)),
  foreign key (org_id, application_id) references public.applications(org_id, id) on delete cascade,
  foreign key (org_id, test_id) references public.psychometric_tests(org_id, id) on delete set null (test_id)
);
create index psychometric_assignments_org_idx on public.psychometric_assignments(org_id, status);
create trigger psychometric_assignments_updated_at before update on public.psychometric_assignments
  for each row execute function private.set_updated_at();

-- Read: HR, and hiring managers for jobs they are assigned to. All writes go
-- through the functions below (HR) or the server (candidates answering).
alter table public.psychometric_assignments enable row level security;
revoke all on public.psychometric_assignments from anon, authenticated;
grant select on public.psychometric_assignments to authenticated;
grant all on public.psychometric_assignments to service_role;

create policy "read accessible psychometric assignments" on public.psychometric_assignments
  for select to authenticated
  using (private.is_hr(org_id) or private.can_access_application(application_id));

-- -----------------------------------------------------------------------------
-- Sending (internal): snapshot the test, open the assignment, queue the email.
-- Reopens a cancelled or skipped one; never replaces an open or submitted one.
-- Returns the assignment id, or null when nothing was sent.
-- -----------------------------------------------------------------------------
create or replace function private.issue_psychometric(p_application uuid, p_test uuid, p_email boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_app  public.applications;
  v_test public.psychometric_tests;
  v_id   uuid;
begin
  select * into v_app from public.applications where id = p_application;
  select * into v_test from public.psychometric_tests
   where id = p_test and org_id = v_app.org_id and archived_at is null and jsonb_array_length(questions) > 0;
  if v_app.id is null or v_test.id is null then
    return null;
  end if;

  insert into public.psychometric_assignments as a
    (org_id, application_id, test_id, test_name, snapshot, status, sent_by, sent_at, due_at)
  values (v_app.org_id, v_app.id, v_test.id, v_test.name,
          jsonb_build_object('name', v_test.name, 'name_ms', v_test.name_ms,
                             'intro_en', v_test.intro_en, 'intro_ms', v_test.intro_ms,
                             'questions', v_test.questions),
          'sent', (select auth.uid()), now(), now() + make_interval(days => v_test.due_days))
  on conflict (application_id) do update
     set test_id = excluded.test_id, test_name = excluded.test_name, snapshot = excluded.snapshot,
         status = 'sent', answers = '{}'::jsonb, sent_by = excluded.sent_by, sent_at = now(),
         due_at = excluded.due_at, started_at = null, submitted_at = null,
         waived_by = null, waived_at = null, waive_reason = null
   where a.status in ('cancelled', 'waived')
  returning id into v_id;

  if v_id is not null and p_email then
    insert into public.messages(org_id, application_id, channel, template_key, to_address, send_after,
                                respect_quiet_hours, created_by)
    select v_app.org_id, v_app.id, 'email', 'psychometric_invite', c.email, now(), true, (select auth.uid())
      from public.candidates c where c.id = v_app.candidate_id;
  end if;
  return v_id;
end $$;
revoke execute on function private.issue_psychometric(uuid, uuid, boolean) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Gate: no Interview / Offer / Hired from an earlier stage until the
-- questionnaire is submitted or skipped. Errcode MC412 tells the app to offer
-- "Skip with a reason".
-- -----------------------------------------------------------------------------
create or replace function private.applications_psychometric_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_to   public.stage_kind;
  v_from public.stage_kind;
begin
  if new.stage_id is not distinct from old.stage_id then
    return new;
  end if;
  select kind into v_to   from public.pipeline_stages where id = new.stage_id;
  select kind into v_from from public.pipeline_stages where id = old.stage_id;
  if v_to not in ('interview', 'offer', 'hired') or v_from in ('interview', 'offer', 'hired') then
    return new;
  end if;
  if (exists (select 1 from public.jobs j where j.id = new.job_id and j.psychometric_test_id is not null)
      or exists (select 1 from public.psychometric_assignments a
                  where a.application_id = new.id and a.status in ('sent', 'in_progress')))
     and not exists (select 1 from public.psychometric_assignments a
                      where a.application_id = new.id and a.status in ('submitted', 'waived')) then
    raise exception 'The psychometric questionnaire is not completed yet' using errcode = 'MC412';
  end if;
  return new;
end $$;
create trigger applications_psychometric_gate before update of stage_id on public.applications
  for each row execute function private.applications_psychometric_gate();

-- After a move: Assessment sends the job's questionnaire (emailing unless the
-- job's automatic emails are paused); Rejected / Withdrawn close an open one
-- and cancel an invitation still waiting to go out.
create or replace function private.applications_psychometric_on_stage()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_kind   public.stage_kind;
  v_test   uuid;
  v_paused boolean;
begin
  if new.stage_id is not distinct from old.stage_id then
    return new;
  end if;
  select kind into v_kind from public.pipeline_stages where id = new.stage_id;

  if v_kind = 'assessment' then
    select psychometric_test_id, automations_paused into v_test, v_paused from public.jobs where id = new.job_id;
    if v_test is not null then
      perform private.issue_psychometric(new.id, v_test, not v_paused);
    end if;
  elsif v_kind in ('rejected', 'withdrawn') then
    update public.psychometric_assignments set status = 'cancelled'
     where application_id = new.id and status in ('sent', 'in_progress');
    update public.messages set status = 'cancelled'
     where application_id = new.id and status = 'queued' and template_key = 'psychometric_invite';
  end if;
  return new;
end $$;
create trigger applications_psychometric_on_stage after update of stage_id on public.applications
  for each row execute function private.applications_psychometric_on_stage();

-- -----------------------------------------------------------------------------
-- HR actions (RPC). Each checks the caller is HR in the application's org.
-- -----------------------------------------------------------------------------

-- Send now (or again after it was skipped or cancelled), e.g. when the job had
-- no questionnaire at the time of the move. Uses the job's test unless one is
-- named.
create or replace function public.send_psychometric(p_application uuid, p_test uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid;
  v_test uuid;
  v_id   uuid;
begin
  select a.org_id, coalesce(p_test, j.psychometric_test_id) into v_org, v_test
    from public.applications a join public.jobs j on j.id = a.job_id where a.id = p_application;
  if v_org is null or not private.is_hr(v_org) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_test is null then
    raise exception 'Choose a questionnaire to send' using errcode = 'P0001';
  end if;
  v_id := private.issue_psychometric(p_application, v_test, true);
  if v_id is null then
    raise exception 'A questionnaire is already open or submitted, or the questionnaire has no questions'
      using errcode = 'MC409';
  end if;
  return v_id;
end $$;

-- Give more time (1–30 days from now) to an open questionnaire, optionally
-- emailing the candidate a reminder.
create or replace function public.extend_psychometric(p_assignment uuid, p_days int, p_remind boolean default false)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_a public.psychometric_assignments;
begin
  select * into v_a from public.psychometric_assignments where id = p_assignment;
  if v_a.id is null or not private.is_hr(v_a.org_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'Choose between 1 and 30 days' using errcode = '22023';
  end if;
  if v_a.status not in ('sent', 'in_progress') then
    raise exception 'Only an open questionnaire can be extended' using errcode = 'MC409';
  end if;
  update public.psychometric_assignments set due_at = now() + make_interval(days => p_days)
   where id = p_assignment returning due_at into v_a.due_at;
  if p_remind then
    insert into public.messages(org_id, application_id, channel, template_key, to_address, send_after,
                                respect_quiet_hours, created_by)
    select v_a.org_id, v_a.application_id, 'email', 'psychometric_invite', c.email, now(), true, (select auth.uid())
      from public.applications a join public.candidates c on c.id = a.candidate_id where a.id = v_a.application_id;
  end if;
  insert into public.audit_log(org_id, actor_id, action, entity, entity_id, metadata)
  values (v_a.org_id, (select auth.uid()), 'psychometric.extend', 'psychometric_assignment', v_a.id::text,
          jsonb_build_object('days', p_days, 'reminder', p_remind));
  return v_a.due_at;
end $$;

-- Skip the questionnaire for one application, with a reason (audited). Opens
-- the gate. A submitted questionnaire cannot be skipped.
create or replace function public.waive_psychometric(p_application uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_app    public.applications;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_name   text;
begin
  select * into v_app from public.applications where id = p_application;
  if v_app.id is null or not private.is_hr(v_app.org_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 3 and 500 then
    raise exception 'Give a reason of 3 to 500 characters' using errcode = '22023';
  end if;
  if exists (select 1 from public.psychometric_assignments where application_id = p_application and status = 'submitted') then
    raise exception 'The questionnaire is already submitted' using errcode = 'MC409';
  end if;

  select t.name into v_name from public.jobs j join public.psychometric_tests t on t.id = j.psychometric_test_id
   where j.id = v_app.job_id;
  insert into public.psychometric_assignments as a
    (org_id, application_id, test_name, snapshot, status, due_at, waived_by, waived_at, waive_reason)
  values (v_app.org_id, v_app.id, coalesce(v_name, 'Questionnaire'), '{}'::jsonb, 'waived', now(),
          (select auth.uid()), now(), v_reason)
  on conflict (application_id) do update
     set status = 'waived', waived_by = excluded.waived_by, waived_at = now(), waive_reason = excluded.waive_reason;
  update public.messages set status = 'cancelled'
   where application_id = p_application and status = 'queued' and template_key = 'psychometric_invite';

  insert into public.audit_log(org_id, actor_id, action, entity, entity_id, metadata)
  values (v_app.org_id, (select auth.uid()), 'psychometric.waive', 'application', v_app.id::text,
          jsonb_build_object('reason', v_reason));
end $$;

revoke execute on function public.send_psychometric(uuid, uuid), public.extend_psychometric(uuid, int, boolean),
  public.waive_psychometric(uuid, text) from public, anon;
grant execute on function public.send_psychometric(uuid, uuid), public.extend_psychometric(uuid, int, boolean),
  public.waive_psychometric(uuid, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Invitation email (English and Malay), editable under Settings → Email
-- templates. The sender adds the link to the candidate's application page.
-- -----------------------------------------------------------------------------
create or replace function private.seed_psychometric_templates(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.message_templates(org_id, key, name, locale, subject, body) values
    (p_org, 'psychometric_invite', 'Questionnaire invitation', 'en',
     'A short questionnaire for your application: {{job_title}}',
     E'Hi {{candidate_name}},\n\nThank you for your interest in {{job_title}} at {{company_name}}. The next step is a short work-style questionnaire. There are no right or wrong answers: tell us how much you agree with each statement.\n\nYou can answer it on your application page using the link below. You can save your answers and come back later. Please submit it by the due date shown on the page.\n\n{{company_name}}'),
    (p_org, 'psychometric_invite', 'Jemputan soal selidik', 'ms',
     'Soal selidik ringkas untuk permohonan anda: {{job_title}}',
     E'Hai {{candidate_name}},\n\nTerima kasih atas minat anda terhadap jawatan {{job_title}} di {{company_name}}. Langkah seterusnya ialah soal selidik ringkas tentang gaya kerja anda. Tiada jawapan betul atau salah: nyatakan sejauh mana anda bersetuju dengan setiap kenyataan.\n\nAnda boleh menjawabnya di halaman permohonan anda melalui pautan di bawah. Anda boleh menyimpan jawapan dan kembali kemudian. Sila hantar sebelum tarikh akhir yang ditunjukkan di halaman itu.\n\n{{company_name}}')
  on conflict (org_id, key, locale, channel) do nothing;
$$;
revoke execute on function private.seed_psychometric_templates(uuid) from public, anon, authenticated;

select private.seed_psychometric_templates(id) from public.organisations;

-- New organisations: the Assessment stage and the invitation templates. Runs
-- after the organisation row is inserted, before create_organisation seeds
-- the other stages (no overlap: the MVP seed has no Assessment stage).
create or replace function private.organisations_seed_psychometrics()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pipeline_stages(org_id, kind, name, public_label, position, is_terminal)
  values (new.id, 'assessment', 'Assessment', 'Assessment', 30, false)
  on conflict (org_id, kind) do nothing;
  perform private.seed_psychometric_templates(new.id);
  return new;
end $$;
create trigger organisations_seed_psychometrics after insert on public.organisations
  for each row execute function private.organisations_seed_psychometrics();
