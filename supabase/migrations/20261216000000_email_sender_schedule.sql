-- =============================================================================
-- Email sender schedule: call the message queue worker every 10 minutes.
--
-- Why: Vercel's free plan runs /api/cron/messages only once a day, so delayed
-- emails (the 48h rejection, quiet-hours holds, retries after a failed send)
-- could go out up to a day late. Supabase Cron (pg_cron) calls the same
-- endpoint every 10 minutes with pg_net. The daily Vercel cron stays as a
-- backup; the worker claims each message before sending, so it is never sent
-- twice.
--
-- Secrets are NOT in this file. Before the first run, add two Vault secrets in
-- the Supabase dashboard (Project Settings -> Vault, or the SQL editor):
--   select vault.create_secret('<same value as CRON_SECRET in Vercel>', 'cron_secret');
--   select vault.create_secret('https://<your live site>', 'site_url');
-- Until both exist each run does nothing and logs a warning.
--
-- Check runs:  select status_code, content from net._http_response order by created desc limit 5;
-- Pause:       select cron.unschedule('send-queued-emails');
-- =============================================================================

-- Calls the worker once. Kept in `private` (not exposed by the API) and only
-- runnable by the database owner, which is who pg_cron runs jobs as.
create or replace function private.run_email_sender()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then
    raise warning 'email sender: Vault or pg_net is not available';
    return;
  end if;

  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'site_url'$q$ into v_url;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'$q$ into v_secret;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    raise warning 'email sender: add the site_url and cron_secret Vault secrets';
    return;
  end if;

  -- Asynchronous: pg_net sends the request after this returns. 55s gives the
  -- worker time to send a full batch before pg_net stops waiting.
  execute $q$select net.http_get(url := $1, headers := $2, timeout_milliseconds := 55000)$q$
    using rtrim(v_url, '/') || '/api/cron/messages',
          jsonb_build_object('Authorization', 'Bearer ' || v_secret);
end $$;

revoke all on function private.run_email_sender() from public;
revoke all on function private.run_email_sender() from anon, authenticated;

-- Turn on the extensions and schedule the job where they exist (Supabase).
-- Elsewhere (the local PGlite test database) this step is skipped.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    -- Scheduling under an existing name replaces that job, so re-running is safe.
    execute $q$select cron.schedule('send-queued-emails', '*/10 * * * *', 'select private.run_email_sender()')$q$;
  else
    raise notice 'pg_cron or pg_net is not available here; email sender not scheduled';
  end if;
end $$;
