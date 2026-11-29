-- Talent pool: candidates may separately agree to be kept longer and
-- contacted about other roles. Optional at apply time, and joinable /
-- leavable at any time from the applicant portal. Consent is recorded per
-- join (consent_records, purpose 'talent_pool'); leaving sets withdrawn_at.

alter table public.organisations
  add column talent_pool_months int not null default 24 check (talent_pool_months between 1 and 120);

-- Talent-pool notices for existing organisations…
insert into public.consent_notices(org_id, purpose, version, locale, body)
select o.id, 'talent_pool', 1, l.locale, l.body
  from public.organisations o
 cross join (values ('en', 'DRAFT — pending legal review. If you agree, we keep your details and resume in our talent pool for up to 24 months after your last application closes, so we can contact you about other suitable roles. This is optional and does not affect your application. You can leave the talent pool at any time from My applications; we then delete your data on our normal schedule.'), ('ms', 'DRAF — menunggu semakan undang-undang. Jika anda bersetuju, kami akan menyimpan butiran dan resume anda dalam kumpulan bakat kami sehingga 24 bulan selepas permohonan terakhir anda ditutup, supaya kami boleh menghubungi anda tentang jawatan lain yang sesuai. Ini adalah pilihan dan tidak menjejaskan permohonan anda. Anda boleh keluar daripada kumpulan bakat pada bila-bila masa melalui Permohonan saya; kami kemudiannya akan memadam data anda mengikut jadual biasa.')) as l(locale, body)
on conflict (org_id, purpose, locale, version) do nothing;

-- …and new ones.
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

  insert into public.consent_notices(org_id, purpose, version, locale, body) values
    (p_org, 'talent_pool', 1, 'en', 'DRAFT — pending legal review. If you agree, we keep your details and resume in our talent pool for up to 24 months after your last application closes, so we can contact you about other suitable roles. This is optional and does not affect your application. You can leave the talent pool at any time from My applications; we then delete your data on our normal schedule.'),
    (p_org, 'talent_pool', 1, 'ms', 'DRAF — menunggu semakan undang-undang. Jika anda bersetuju, kami akan menyimpan butiran dan resume anda dalam kumpulan bakat kami sehingga 24 bulan selepas permohonan terakhir anda ditutup, supaya kami boleh menghubungi anda tentang jawatan lain yang sesuai. Ini adalah pilihan dan tidak menjejaskan permohonan anda. Anda boleh keluar daripada kumpulan bakat pada bila-bila masa melalui Permohonan saya; kami kemudiannya akan memadam data anda mengikut jadual biasa.');
end $$;

-- Applications can carry the optional talent-pool consent. The old 13-arg
-- version is replaced (not overloaded) so the API has one function.
drop function public.submit_application(uuid, text, text, text, text, text, text, jsonb, uuid, text, text, text, int);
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
  p_file_size  int,
  p_pool_notice_id uuid default null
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

  -- Optional, separate consent to the talent pool (never required to apply).
  if p_pool_notice_id is not null then
    if not exists (select 1 from public.consent_notices
                    where id = p_pool_notice_id and org_id = v_org and purpose = 'talent_pool') then
      raise exception 'Invalid talent pool notice' using errcode = '22023';
    end if;
    if not exists (select 1 from public.consent_records
                    where candidate_id = v_candidate and purpose = 'talent_pool' and withdrawn_at is null) then
      insert into public.consent_records(org_id, candidate_id, application_id, notice_id, purpose)
      values (v_org, v_candidate, v_app, p_pool_notice_id, 'talent_pool');
    end if;
  end if;

  -- Confirmation is transactional, so it ignores quiet hours (AP-04).
  insert into public.messages(org_id, application_id, channel, template_key, to_address, respect_quiet_hours)
  values (v_org, v_app, 'email', 'application_received', v_email, false)
  returning id into v_message;

  return jsonb_build_object('application_id', v_app, 'message_id', v_message, 'org_id', v_org);
end $$;
revoke execute on function public.submit_application(uuid, text, text, text, text, text, text, jsonb, uuid, text, text, text, int, uuid)
  from public, anon, authenticated;
grant execute on function public.submit_application(uuid, text, text, text, text, text, text, jsonb, uuid, text, text, text, int, uuid)
  to service_role;

-- Retention with the talent pool: members are kept talent_pool_months after
-- the later of their last role closing and joining the pool; everyone else
-- retention_months after their last role closed (unchanged).
create or replace function private.candidate_retention()
returns table (org_id uuid, candidate_id uuid, delete_after timestamptz)
language sql stable security definer set search_path = '' as $$
  with ends as (
    select c.org_id, c.id as candidate_id, c.created_at,
           count(a.id) as apps,
           bool_or(a.id is not null and
                   case when j.status in ('closed', 'archived') then false
                        when j.closes_at is not null and j.closes_at < now() then false
                        else true end) as any_open,
           max(case when j.status in ('closed', 'archived') then coalesce(j.closed_at, j.updated_at)
                    when j.closes_at is not null and j.closes_at < now() then j.closes_at end) as last_end
      from public.candidates c
      left join public.applications a on a.candidate_id = c.id
      left join public.jobs j on j.id = a.job_id
     group by c.org_id, c.id, c.created_at
  ),
  pool as (
    select r.candidate_id, max(r.given_at) as since
      from public.consent_records r
     where r.purpose = 'talent_pool' and r.withdrawn_at is null
     group by r.candidate_id
  )
  select e.org_id, e.candidate_id,
         case when p.candidate_id is not null then
                greatest(case when e.apps = 0 then e.created_at else e.last_end end, p.since)
                  + make_interval(months => o.talent_pool_months)
              else
                (case when e.apps = 0 then e.created_at else e.last_end end)
                  + make_interval(months => o.retention_months)
         end
    from ends e
    join public.organisations o on o.id = e.org_id
    left join pool p on p.candidate_id = e.candidate_id
   where not coalesce(e.any_open, false);
$$;
revoke execute on function private.candidate_retention() from public, anon, authenticated;
