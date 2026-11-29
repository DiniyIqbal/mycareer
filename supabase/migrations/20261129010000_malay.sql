-- Bahasa Melayu for candidates (careers site in EN and MS).

-- Data requests remember the language the candidate used, so every email
-- about the request is in that language.
alter table public.data_requests
  add column locale text not null default 'en' check (locale in ('en', 'ms'));

-- Malay versions of the stage emails, for existing organisations…
insert into public.message_templates(org_id, key, name, locale, subject, body)
select o.id, 'interview_invite', 'Jemputan temu duga', 'ms', 'Temu duga untuk {{job_title}}', E'Hai {{candidate_name}},

Berita baik: kami ingin menjemput anda ke temu duga bagi jawatan {{job_title}}. Kami akan menghubungi anda tidak lama lagi untuk menetapkan masa.

{{company_name}}'
  from public.organisations o
on conflict (org_id, key, locale, channel) do nothing;

insert into public.message_templates(org_id, key, name, locale, subject, body)
select o.id, 'offer_pending', 'Tawaran dalam proses', 'ms', 'Maklumat terkini permohonan anda untuk {{job_title}}', E'Hai {{candidate_name}},

Kami sedang menyediakan tawaran bagi jawatan {{job_title}} dan akan menghubungi anda tidak lama lagi.

{{company_name}}'
  from public.organisations o
on conflict (org_id, key, locale, channel) do nothing;

insert into public.message_templates(org_id, key, name, locale, subject, body)
select o.id, 'rejected', 'Tidak diteruskan', 'ms', 'Permohonan anda untuk {{job_title}}', E'Hai {{candidate_name}},

Terima kasih atas minat anda terhadap jawatan {{job_title}} di {{company_name}}. Selepas pertimbangan teliti, kami tidak akan meneruskan permohonan anda buat masa ini. Kami doakan anda berjaya dalam pencarian kerja anda.

{{company_name}}'
  from public.organisations o
on conflict (org_id, key, locale, channel) do nothing;

-- …and for new ones.
create or replace function private.seed_organisation(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pipeline_stages(org_id, kind, name, public_label, position, is_terminal) values
    (p_org, 'new',          'New',          'Application received', 10, false),
    (p_org, 'under_review', 'Under review', 'Under review',         20, false),
    (p_org, 'interview',    'Interview',    'Interview',            50, false),
    (p_org, 'offer',        'Offer',        'Offer',                60, false),
    (p_org, 'hired',        'Hired',        'Hired',                70, true),
    (p_org, 'rejected',     'Rejected',     'Not progressing',      80, true),
    (p_org, 'withdrawn',    'Withdrawn',    'Withdrawn',            90, true);
  -- Phase 2 inserts 'assessment' (30) and 'shortlisted' (40).

  insert into public.message_templates(org_id, key, name, locale, subject, body) values
    (p_org, 'application_received', 'Application received', 'en',
     'We received your application for {{job_title}}',
     E'Hi {{candidate_name}},\n\nThank you for applying for {{job_title}} at {{company_name}}. Our team will review your application and contact you about next steps.\n\n{{company_name}}'),
    (p_org, 'application_received', 'Permohonan diterima', 'ms',
     'Permohonan anda untuk {{job_title}} telah diterima',
     E'Hai {{candidate_name}},\n\nTerima kasih kerana memohon jawatan {{job_title}} di {{company_name}}. Pasukan kami akan menyemak permohonan anda dan menghubungi anda tentang langkah seterusnya.\n\n{{company_name}}'),
    (p_org, 'interview_invite', 'Interview invitation', 'en',
     'Interview for {{job_title}}',
     E'Hi {{candidate_name}},\n\nGood news: we would like to invite you to interview for {{job_title}}. We will contact you shortly to arrange a time.\n\n{{company_name}}'),
    (p_org, 'offer_pending', 'Offer pending', 'en',
     'An update on your application for {{job_title}}',
     E'Hi {{candidate_name}},\n\nWe are preparing an offer for {{job_title}} and will be in touch soon.\n\n{{company_name}}'),
    (p_org, 'rejected', 'Not progressing', 'en',
     'Your application for {{job_title}}',
     E'Hi {{candidate_name}},\n\nThank you for your interest in {{job_title}} at {{company_name}}. After careful review, we will not be moving forward with your application at this time. We wish you the best in your search.\n\n{{company_name}}');

  insert into public.message_templates(org_id, key, name, locale, subject, body) values
    (p_org, 'interview_invite', 'Jemputan temu duga', 'ms',
     'Temu duga untuk {{job_title}}',
     E'Hai {{candidate_name}},

Berita baik: kami ingin menjemput anda ke temu duga bagi jawatan {{job_title}}. Kami akan menghubungi anda tidak lama lagi untuk menetapkan masa.

{{company_name}}'),
    (p_org, 'offer_pending', 'Tawaran dalam proses', 'ms',
     'Maklumat terkini permohonan anda untuk {{job_title}}',
     E'Hai {{candidate_name}},

Kami sedang menyediakan tawaran bagi jawatan {{job_title}} dan akan menghubungi anda tidak lama lagi.

{{company_name}}'),
    (p_org, 'rejected', 'Tidak diteruskan', 'ms',
     'Permohonan anda untuk {{job_title}}',
     E'Hai {{candidate_name}},

Terima kasih atas minat anda terhadap jawatan {{job_title}} di {{company_name}}. Selepas pertimbangan teliti, kami tidak akan meneruskan permohonan anda buat masa ini. Kami doakan anda berjaya dalam pencarian kerja anda.

{{company_name}}');

  -- Minimal stage-change automations pulled into the MVP (decision 2026-11-26).
  -- Rejection waits 48h, giving HR a window to undo by moving the candidate.
  insert into public.automation_rules(org_id, trigger_stage_kind, delay_minutes, template_key) values
    (p_org, 'interview', 0,    'interview_invite'),
    (p_org, 'offer',     0,    'offer_pending'),
    (p_org, 'rejected',  2880, 'rejected');

  insert into public.consent_notices(org_id, purpose, version, locale, body) values
    (p_org, 'application', 1, 'en',
     'DRAFT — pending legal review. We collect your details and resume to assess your application for this role and to contact you about it. We keep this data for 12 months after the role closes unless you agree to stay in our talent pool. You can ask to access, correct, export or delete your data at any time.'),
    (p_org, 'application', 1, 'ms',
     'DRAF — menunggu semakan undang-undang. Kami mengumpul butiran dan resume anda untuk menilai permohonan anda bagi jawatan ini dan menghubungi anda mengenainya. Data ini disimpan selama 12 bulan selepas jawatan ditutup melainkan anda bersetuju untuk kekal dalam kumpulan bakat kami. Anda boleh meminta untuk mengakses, membetulkan, mengeksport atau memadam data anda pada bila-bila masa.');
end $$;

-- A returning candidate's language follows their latest application.
create or replace function public.submit_application(
  p_job_id     uuid,
  p_email      text,
  p_full_name  text,
  p_phone      text,
  p_timezone   text,
  p_locale     text,
  p_source     text,
  p_answers    jsonb,
  p_notice_id  uuid,
  p_file_path  text,
  p_file_name  text,
  p_file_mime  text,
  p_file_size  int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email     text := lower(trim(p_email));
  v_org       uuid;
  v_purpose   text;
  v_stage     uuid;
  v_candidate uuid;
  v_file      uuid;
  v_app       uuid;
  v_message   uuid;
begin
  select org_id into v_org from public.jobs where id = p_job_id;
  if v_org is null then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;

  -- The notice the applicant saw must belong to this organisation.
  select purpose into v_purpose from public.consent_notices
   where id = p_notice_id and org_id = v_org;
  if v_purpose is distinct from 'application' then
    raise exception 'Invalid consent notice' using errcode = '22023';
  end if;

  select id into v_stage from public.pipeline_stages where org_id = v_org and kind = 'new';

  -- A returning candidate keeps their existing profile: a public form must not
  -- let anyone overwrite another person's name or phone by typing their email.
  insert into public.candidates(org_id, email, full_name, phone, timezone, locale)
  values (v_org, v_email, trim(p_full_name), nullif(trim(p_phone), ''),
          nullif(p_timezone, ''), coalesce(p_locale, 'en'))
  on conflict (org_id, email) do update
     set timezone = coalesce(public.candidates.timezone, excluded.timezone),
         locale   = excluded.locale
  returning id into v_candidate;

  insert into public.candidate_files(org_id, candidate_id, kind, storage_path, original_name, mime_type, size_bytes)
  values (v_org, v_candidate, 'resume', p_file_path, left(p_file_name, 255), p_file_mime, p_file_size)
  returning id into v_file;

  -- The insert guard trigger rejects closed / draft / expired jobs, and
  -- unique (job_id, candidate_id) rejects a second application (23505).
  insert into public.applications(org_id, job_id, candidate_id, stage_id, resume_file_id, source, answers)
  values (v_org, p_job_id, v_candidate, v_stage, v_file,
          coalesce(nullif(p_source, ''), 'careers_page'), coalesce(p_answers, '{}'::jsonb))
  returning id into v_app;

  insert into public.consent_records(org_id, candidate_id, application_id, notice_id, purpose)
  values (v_org, v_candidate, v_app, p_notice_id, 'application');

  -- Confirmation is transactional, so it ignores quiet hours (AP-04).
  insert into public.messages(org_id, application_id, channel, template_key, to_address, respect_quiet_hours)
  values (v_org, v_app, 'email', 'application_received', v_email, false)
  returning id into v_message;

  return jsonb_build_object('application_id', v_app, 'message_id', v_message, 'org_id', v_org);
end $$;
